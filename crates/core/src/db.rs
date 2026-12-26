use crate::models::{
    AppSettings, CommandTemplate, CommandTemplateInput, DownloadMode, HistoryItem, QueueItem,
    QueueStatus,
};
use anyhow::{anyhow, Context, Result};
use chrono::Utc;
use rusqlite::{params, types::Value as SqlValue, Connection, OptionalExtension};
use std::path::Path;
use std::str::FromStr;
use std::sync::{Arc, Mutex};

const SETTINGS_KEY: &str = "app_settings";

#[derive(Clone)]
pub struct Database {
    conn: Arc<Mutex<Connection>>,
}

impl Database {
    pub fn open(db_path: &Path) -> Result<Self> {
        if let Some(parent) = db_path.parent() {
            if !parent.as_os_str().is_empty() {
                std::fs::create_dir_all(parent).with_context(|| {
                    format!("Failed to create DB directory: {}", parent.display())
                })?;
            }
        }

        let conn = Connection::open(db_path)
            .with_context(|| format!("Failed to open SQLite database: {}", db_path.display()))?;
        conn.execute_batch(
            "PRAGMA journal_mode=WAL; PRAGMA foreign_keys=ON; PRAGMA busy_timeout=5000;",
        )
        .context("Failed to configure SQLite pragmas")?;

        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.init_schema()?;
        db.seed_default_templates()?;
        Ok(db)
    }

    pub fn open_in_memory() -> Result<Self> {
        let conn = Connection::open_in_memory().context("Failed to open in-memory SQLite DB")?;
        conn.execute_batch("PRAGMA foreign_keys=ON;")?;
        let db = Self {
            conn: Arc::new(Mutex::new(conn)),
        };
        db.init_schema()?;
        db.seed_default_templates()?;
        Ok(db)
    }

    fn lock(&self) -> Result<std::sync::MutexGuard<'_, Connection>> {
        self.conn
            .lock()
            .map_err(|_| anyhow!("SQLite connection mutex poisoned"))
    }

    fn init_schema(&self) -> Result<()> {
        let conn = self.lock()?;
        conn.execute_batch(
            r#"
            CREATE TABLE IF NOT EXISTS settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS queue_items (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                author TEXT,
                thumbnail TEXT,
                duration REAL,
                mode TEXT NOT NULL,
                status TEXT NOT NULL,
                percent REAL NOT NULL,
                speed TEXT,
                eta TEXT,
                downloaded_bytes INTEGER NOT NULL,
                total_bytes INTEGER,
                output_dir TEXT NOT NULL,
                output_path TEXT,
                error_message TEXT,
                request_json TEXT NOT NULL,
                log_tail_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS history_items (
                id TEXT PRIMARY KEY,
                url TEXT NOT NULL,
                title TEXT NOT NULL,
                author TEXT,
                thumbnail TEXT,
                duration REAL,
                mode TEXT NOT NULL,
                format_note TEXT,
                container TEXT,
                file_path TEXT NOT NULL,
                file_size INTEGER,
                completed_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS command_templates (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                content TEXT NOT NULL,
                description TEXT,
                use_as_extra_args INTEGER NOT NULL DEFAULT 0,
                shortcut_name TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            UPDATE queue_items
            SET percent = 0.0, downloaded_bytes = 0, total_bytes = NULL, speed = NULL, eta = NULL
            WHERE status = 'failed' AND percent >= 100.0;
            "#,
        )
        .context("Failed to initialize database schema")?;
        Ok(())
    }

    fn seed_default_templates(&self) -> Result<()> {
        let conn = self.lock()?;
        let count: i64 =
            conn.query_row("SELECT COUNT(*) FROM command_templates", [], |r| r.get(0))?;
        if count > 0 {
            return Ok(());
        }

        let now = Utc::now().to_rfc3339();
        let seeds: [(&str, &str, &str, &str); 4] = [
            (
                "Best MP4 1080p (Compatible)",
                r#"-f "bv*[height<=1080][ext=mp4]+ba[ext=m4a]/b[height<=1080][ext=mp4]/b" --merge-output-format mp4"#,
                "Compatible 1080p MP4 with AAC audio",
                "1080p MP4",
            ),
            (
                "Best Audio FLAC + Cover",
                "-x --audio-format flac --embed-thumbnail --embed-metadata",
                "Lossless FLAC audio with embedded cover art and metadata",
                "FLAC",
            ),
            (
                "Archival MKV (Subs + Chapters + SponsorBlock)",
                r#"-f "bv*+ba/b" --merge-output-format mkv --embed-subs --sub-langs "en.*,es.*" --embed-chapters --sponsorblock-remove default"#,
                "Full quality MKV archive with subtitles, chapters, and SponsorBlock",
                "Archive MKV",
            ),
            (
                "Fast 720p Clip",
                r#"-f "bv*[height<=720]+ba/b[height<=720]/b" --merge-output-format mp4"#,
                "Quick 720p MP4 clip download",
                "720p Clip",
            ),
        ];

        for (name, content, description, shortcut) in seeds {
            conn.execute(
                "INSERT INTO command_templates (name, content, description, use_as_extra_args, shortcut_name, created_at, updated_at)
                 VALUES (?1, ?2, ?3, 0, ?4, ?5, ?5)",
                params![name, content, description, shortcut, now],
            )?;
        }

        Ok(())
    }

    pub fn get_settings(&self) -> Result<AppSettings> {
        let conn = self.lock()?;
        let json: Option<String> = conn
            .query_row(
                "SELECT value FROM settings WHERE key = ?1",
                params![SETTINGS_KEY],
                |r| r.get(0),
            )
            .optional()?;

        match json {
            Some(raw) => serde_json::from_str(&raw).context("Failed to deserialize AppSettings"),
            None => Ok(AppSettings::default()),
        }
    }

    pub fn save_settings(&self, settings: &AppSettings) -> Result<()> {
        let json = serde_json::to_string(settings).context("Failed to serialize AppSettings")?;
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO settings (key, value) VALUES (?1, ?2)
             ON CONFLICT(key) DO UPDATE SET value = excluded.value",
            params![SETTINGS_KEY, json],
        )?;
        Ok(())
    }

    fn row_to_queue_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<QueueItem> {
        let mode_str: String = row.get(6)?;
        let status_str: String = row.get(7)?;
        let raw_percent: f64 = row.get(8)?;
        let downloaded_i64: i64 = row.get(11)?;
        let total_i64: Option<i64> = row.get(12)?;
        let log_json: String = row.get(17)?;

        let status = QueueStatus::from_str(&status_str).unwrap_or(QueueStatus::Queued);
        let downloaded_bytes = downloaded_i64.max(0) as u64;
        let mut total_bytes = total_i64.map(|v| v.max(0) as u64);
        let mut percent = if !raw_percent.is_finite() {
            0.0
        } else {
            raw_percent.clamp(0.0, 100.0)
        };
        if status == QueueStatus::Failed && percent >= 100.0 {
            percent = if downloaded_bytes == 0 { 0.0 } else { 99.0 };
            if total_bytes.is_some_and(|t| downloaded_bytes >= t) {
                total_bytes = None;
            }
        }

        Ok(QueueItem {
            id: row.get(0)?,
            url: row.get(1)?,
            title: row.get(2)?,
            author: row.get(3)?,
            thumbnail: row.get(4)?,
            duration: row.get(5)?,
            mode: DownloadMode::from_str(&mode_str).unwrap_or(DownloadMode::Video),
            status,
            phase: None,
            phase_started_at: None,
            percent,
            speed: row.get(9)?,
            eta: row.get(10)?,
            downloaded_bytes,
            total_bytes,
            output_dir: row.get(13)?,
            output_path: row.get(14)?,
            error_message: row.get(15)?,
            request_json: row.get(16)?,
            log_tail: serde_json::from_str(&log_json).unwrap_or_default(),
            created_at: row.get(18)?,
            updated_at: row.get(19)?,
        })
    }

    pub fn list_queue(&self) -> Result<Vec<QueueItem>> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT id, url, title, author, thumbnail, duration, mode, status, percent, speed, eta,
                    downloaded_bytes, total_bytes, output_dir, output_path, error_message,
                    request_json, log_tail_json, created_at, updated_at
             FROM queue_items
             ORDER BY created_at DESC",
        )?;

        let items = stmt
            .query_map([], Self::row_to_queue_item)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(items)
    }

    pub fn get_queue_item(&self, id: &str) -> Result<Option<QueueItem>> {
        let conn = self.lock()?;
        let item = conn
            .query_row(
                "SELECT id, url, title, author, thumbnail, duration, mode, status, percent, speed, eta,
                        downloaded_bytes, total_bytes, output_dir, output_path, error_message,
                        request_json, log_tail_json, created_at, updated_at
                 FROM queue_items
                 WHERE id = ?1",
                params![id],
                Self::row_to_queue_item,
            )
            .optional()?;
        Ok(item)
    }

    pub fn upsert_queue_item(&self, item: &QueueItem) -> Result<()> {
        let log_json = serde_json::to_string(&item.log_tail).unwrap_or_else(|_| "[]".to_string());
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO queue_items (
                id, url, title, author, thumbnail, duration, mode, status, percent, speed, eta,
                downloaded_bytes, total_bytes, output_dir, output_path, error_message,
                request_json, log_tail_json, created_at, updated_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15, ?16, ?17, ?18, ?19, ?20)
             ON CONFLICT(id) DO UPDATE SET
                url = excluded.url,
                title = excluded.title,
                author = excluded.author,
                thumbnail = excluded.thumbnail,
                duration = excluded.duration,
                mode = excluded.mode,
                status = excluded.status,
                percent = excluded.percent,
                speed = excluded.speed,
                eta = excluded.eta,
                downloaded_bytes = excluded.downloaded_bytes,
                total_bytes = excluded.total_bytes,
                output_dir = excluded.output_dir,
                output_path = excluded.output_path,
                error_message = excluded.error_message,
                request_json = excluded.request_json,
                log_tail_json = excluded.log_tail_json,
                updated_at = excluded.updated_at",
            params![
                item.id,
                item.url,
                item.title,
                item.author,
                item.thumbnail,
                item.duration,
                item.mode.as_str(),
                item.status.as_str(),
                item.percent,
                item.speed,
                item.eta,
                item.downloaded_bytes as i64,
                item.total_bytes.map(|v| v as i64),
                item.output_dir,
                item.output_path,
                item.error_message,
                item.request_json,
                log_json,
                item.created_at,
                item.updated_at,
            ],
        )?;
        Ok(())
    }

    pub fn update_queue_status(
        &self,
        id: &str,
        status: QueueStatus,
        error: Option<&str>,
    ) -> Result<()> {
        let now = Utc::now().to_rfc3339();
        let conn = self.lock()?;
        conn.execute(
            "UPDATE queue_items SET status = ?1, error_message = ?2, updated_at = ?3 WHERE id = ?4",
            params![status.as_str(), error, now, id],
        )?;
        Ok(())
    }

    pub fn mark_running_as_paused(&self) -> Result<usize> {
        let now = Utc::now().to_rfc3339();
        let conn = self.lock()?;
        let affected = conn.execute(
            "UPDATE queue_items SET status = 'paused', speed = NULL, eta = NULL, updated_at = ?1 WHERE status = 'running'",
            params![now],
        )?;
        Ok(affected)
    }

    pub fn delete_queue_item(&self, id: &str) -> Result<()> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM queue_items WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn clear_finished_queue(&self) -> Result<usize> {
        let conn = self.lock()?;
        let affected = conn.execute(
            "DELETE FROM queue_items WHERE status IN ('completed', 'failed', 'cancelled')",
            [],
        )?;
        Ok(affected)
    }

    fn row_to_history_item(row: &rusqlite::Row<'_>) -> rusqlite::Result<HistoryItem> {
        let mode_str: String = row.get(6)?;
        let file_path: String = row.get(9)?;
        let file_size_i64: Option<i64> = row.get(10)?;
        let file_exists = Path::new(&file_path).exists();

        Ok(HistoryItem {
            id: row.get(0)?,
            url: row.get(1)?,
            title: row.get(2)?,
            author: row.get(3)?,
            thumbnail: row.get(4)?,
            duration: row.get(5)?,
            mode: DownloadMode::from_str(&mode_str).unwrap_or(DownloadMode::Video),
            format_note: row.get(7)?,
            container: row.get(8)?,
            file_path,
            file_size: file_size_i64.map(|v| v.max(0) as u64),
            file_exists,
            completed_at: row.get(11)?,
        })
    }

    pub fn list_history(
        &self,
        search: Option<&str>,
        mode_filter: Option<&str>,
    ) -> Result<Vec<HistoryItem>> {
        let mut sql = String::from(
            "SELECT id, url, title, author, thumbnail, duration, mode, format_note, container,
                    file_path, file_size, completed_at
             FROM history_items",
        );
        let mut clauses: Vec<String> = Vec::new();
        let mut values: Vec<SqlValue> = Vec::new();

        if let Some(m) = mode_filter.map(str::trim).filter(|s| !s.is_empty()) {
            let lower = m.to_ascii_lowercase();
            if lower != "all" {
                clauses.push("mode = ?".to_string());
                values.push(SqlValue::Text(lower));
            }
        }

        if let Some(q) = search.map(str::trim).filter(|s| !s.is_empty()) {
            let like = format!("%{q}%");
            clauses.push("(title LIKE ? OR author LIKE ? OR url LIKE ? OR file_path LIKE ?)".to_string());
            values.push(SqlValue::Text(like.clone()));
            values.push(SqlValue::Text(like.clone()));
            values.push(SqlValue::Text(like.clone()));
            values.push(SqlValue::Text(like));
        }

        if !clauses.is_empty() {
            sql.push_str(" WHERE ");
            sql.push_str(&clauses.join(" AND "));
        }
        sql.push_str(" ORDER BY completed_at DESC");

        let conn = self.lock()?;
        let mut stmt = conn.prepare(&sql)?;
        let items = stmt
            .query_map(rusqlite::params_from_iter(values.iter()), Self::row_to_history_item)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(items)
    }

    pub fn get_history_item(&self, id: &str) -> Result<Option<HistoryItem>> {
        let conn = self.lock()?;
        let item = conn
            .query_row(
                "SELECT id, url, title, author, thumbnail, duration, mode, format_note, container,
                        file_path, file_size, completed_at
                 FROM history_items
                 WHERE id = ?1",
                params![id],
                Self::row_to_history_item,
            )
            .optional()?;
        Ok(item)
    }

    pub fn insert_history_item(&self, item: &HistoryItem) -> Result<()> {
        let conn = self.lock()?;
        conn.execute(
            "INSERT INTO history_items (
                id, url, title, author, thumbnail, duration, mode, format_note, container,
                file_path, file_size, completed_at
             ) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)
             ON CONFLICT(id) DO UPDATE SET
                file_path = excluded.file_path,
                file_size = excluded.file_size,
                completed_at = excluded.completed_at",
            params![
                item.id,
                item.url,
                item.title,
                item.author,
                item.thumbnail,
                item.duration,
                item.mode.as_str(),
                item.format_note,
                item.container,
                item.file_path,
                item.file_size.map(|v| v as i64),
                item.completed_at,
            ],
        )?;
        Ok(())
    }

    pub fn delete_history_item(&self, id: &str) -> Result<()> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM history_items WHERE id = ?1", params![id])?;
        Ok(())
    }

    pub fn clear_history(&self) -> Result<()> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM history_items", [])?;
        Ok(())
    }

    fn row_to_template(row: &rusqlite::Row<'_>) -> rusqlite::Result<CommandTemplate> {
        let extra_int: i64 = row.get(4)?;
        Ok(CommandTemplate {
            id: row.get(0)?,
            name: row.get(1)?,
            content: row.get(2)?,
            description: row.get(3)?,
            use_as_extra_args: extra_int != 0,
            shortcut_name: row.get(5)?,
            created_at: row.get(6)?,
            updated_at: row.get(7)?,
        })
    }

    pub fn list_templates(&self) -> Result<Vec<CommandTemplate>> {
        let conn = self.lock()?;
        let mut stmt = conn.prepare(
            "SELECT id, name, content, description, use_as_extra_args, shortcut_name, created_at, updated_at
             FROM command_templates
             ORDER BY id ASC",
        )?;
        let items = stmt
            .query_map([], Self::row_to_template)?
            .collect::<rusqlite::Result<Vec<_>>>()?;
        Ok(items)
    }

    pub fn upsert_template(&self, input: &CommandTemplateInput) -> Result<CommandTemplate> {
        let now = Utc::now().to_rfc3339();
        let conn = self.lock()?;
        let extra_int: i64 = if input.use_as_extra_args { 1 } else { 0 };

        let target_id = if let Some(id) = input.id {
            let changed = conn.execute(
                "UPDATE command_templates
                 SET name = ?1, content = ?2, description = ?3, use_as_extra_args = ?4,
                     shortcut_name = ?5, updated_at = ?6
                 WHERE id = ?7",
                params![
                    input.name,
                    input.content,
                    input.description,
                    extra_int,
                    input.shortcut_name,
                    now,
                    id,
                ],
            )?;
            if changed == 0 {
                return Err(anyhow!("Command template {id} not found"));
            }
            id
        } else {
            conn.execute(
                "INSERT INTO command_templates (name, content, description, use_as_extra_args, shortcut_name, created_at, updated_at)
                 VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?6)",
                params![
                    input.name,
                    input.content,
                    input.description,
                    extra_int,
                    input.shortcut_name,
                    now,
                ],
            )?;
            conn.last_insert_rowid()
        };

        let tpl = conn.query_row(
            "SELECT id, name, content, description, use_as_extra_args, shortcut_name, created_at, updated_at
             FROM command_templates
             WHERE id = ?1",
            params![target_id],
            Self::row_to_template,
        )?;
        Ok(tpl)
    }

    pub fn delete_template(&self, id: i64) -> Result<()> {
        let conn = self.lock()?;
        conn.execute("DELETE FROM command_templates WHERE id = ?1", params![id])?;
        Ok(())
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::models::{AccentColor, AppLanguage, DownloadEngine, ThemeMode};

    #[test]
    fn settings_roundtrip() {
        let db = Database::open_in_memory().unwrap();
        let default_settings = db.get_settings().unwrap();
        assert_eq!(default_settings.max_concurrent, 3);
        assert_eq!(default_settings.language, AppLanguage::Es);
        assert_eq!(default_settings.download_engine, DownloadEngine::Auto);
        assert_eq!(default_settings.concurrent_fragments, 8);
        assert!(default_settings.minimize_to_tray_on_active_downloads);
        assert!(!default_settings.check_updates_on_startup);
        assert!(!default_settings.startup_update_choice_asked);
        assert!(!default_settings.youtube_premium_ios_experimental);

        let mut custom = default_settings;
        custom.max_concurrent = 5;
        custom.theme_mode = ThemeMode::Amoled;
        custom.accent_color = AccentColor::Purple;
        custom.language = AppLanguage::En;
        custom.use_aria2c = true;
        custom.download_engine = DownloadEngine::Aria2c;
        custom.concurrent_fragments = 12;
        custom.minimize_to_tray_on_active_downloads = false;
        custom.cookies_from_browser = Some("firefox".to_string());
        custom.check_updates_on_startup = true;
        custom.startup_update_choice_asked = true;
        custom.youtube_premium_ios_experimental = true;
        db.save_settings(&custom).unwrap();

        let loaded = db.get_settings().unwrap();
        assert_eq!(loaded.max_concurrent, 5);
        assert_eq!(loaded.theme_mode, ThemeMode::Amoled);
        assert_eq!(loaded.accent_color, AccentColor::Purple);
        assert_eq!(loaded.language, AppLanguage::En);
        assert!(loaded.use_aria2c);
        assert_eq!(loaded.download_engine, DownloadEngine::Aria2c);
        assert_eq!(loaded.concurrent_fragments, 12);
        assert!(!loaded.minimize_to_tray_on_active_downloads);
        assert_eq!(loaded.cookies_from_browser.as_deref(), Some("firefox"));
        assert!(loaded.check_updates_on_startup);
        assert!(loaded.startup_update_choice_asked);
        assert!(loaded.youtube_premium_ios_experimental);
    }

    #[test]
    fn legacy_settings_json_defaults_updater_fields() {
        let legacy_json = r#"{
            "downloadDir": "C:\\Downloads\\Clipo",
            "maxConcurrent": 3,
            "themeMode": "system",
            "accentColor": "blue",
            "language": "es",
            "filenameTemplate": "%(title)s.%(ext)s",
            "defaultVideoContainer": "mp4",
            "defaultAudioContainer": "mp3",
            "embedMetadata": true,
            "embedThumbnail": true,
            "embedChapters": true,
            "useAria2c": false,
            "useCookies": false,
            "cookiesFile": null,
            "cookiesFromBrowser": null,
            "sponsorblockDefault": null,
            "clipboardAutoDetect": true
        }"#;
        let parsed: AppSettings = serde_json::from_str(legacy_json).unwrap();
        assert_eq!(parsed.download_engine, DownloadEngine::Auto);
        assert_eq!(parsed.concurrent_fragments, 8);
        assert!(parsed.minimize_to_tray_on_active_downloads);
        assert!(!parsed.check_updates_on_startup);
        assert!(!parsed.startup_update_choice_asked);
        assert!(!parsed.youtube_premium_ios_experimental);
    }

    #[test]
    fn seeds_four_default_templates_and_supports_crud() {
        let db = Database::open_in_memory().unwrap();
        let seeded = db.list_templates().unwrap();
        assert_eq!(seeded.len(), 4);
        assert!(seeded[0].name.contains("1080p"));
        assert!(seeded[1].name.contains("FLAC"));
        assert!(seeded[2].name.contains("MKV"));
        assert!(seeded[3].name.contains("720p"));

        let created = db
            .upsert_template(&CommandTemplateInput {
                id: None,
                name: "Custom Opus".to_string(),
                content: "-x --audio-format opus".to_string(),
                description: Some("Compact audio".to_string()),
                use_as_extra_args: true,
                shortcut_name: Some("Opus".to_string()),
            })
            .unwrap();
        assert_eq!(created.name, "Custom Opus");
        assert!(created.use_as_extra_args);

        let updated = db
            .upsert_template(&CommandTemplateInput {
                id: Some(created.id),
                name: "Custom Opus V2".to_string(),
                content: "-x --audio-format opus --audio-quality 128K".to_string(),
                description: None,
                use_as_extra_args: false,
                shortcut_name: None,
            })
            .unwrap();
        assert_eq!(updated.id, created.id);
        assert_eq!(updated.name, "Custom Opus V2");

        db.delete_template(created.id).unwrap();
        assert_eq!(db.list_templates().unwrap().len(), 4);
    }

    #[test]
    fn queue_lifecycle_crud() {
        let db = Database::open_in_memory().unwrap();
        let now = Utc::now().to_rfc3339();
        let item = QueueItem {
            id: "q-1".to_string(),
            url: "https://example.com/v1".to_string(),
            title: "Video One".to_string(),
            author: Some("Author".to_string()),
            thumbnail: None,
            duration: Some(90.0),
            mode: DownloadMode::Video,
            status: QueueStatus::Running,
            phase: None,
            phase_started_at: None,
            percent: 42.5,
            speed: Some("2.0MiB/s".to_string()),
            eta: Some("00:12".to_string()),
            downloaded_bytes: 1024,
            total_bytes: Some(2048),
            output_dir: "Downloads/Clipo".to_string(),
            output_path: None,
            error_message: None,
            request_json: "{}".to_string(),
            log_tail: vec!["line 1".to_string(), "line 2".to_string()],
            created_at: now.clone(),
            updated_at: now.clone(),
        };

        db.upsert_queue_item(&item).unwrap();
        let fetched = db.get_queue_item("q-1").unwrap().unwrap();
        assert_eq!(fetched.log_tail.len(), 2);
        assert_eq!(fetched.status, QueueStatus::Running);

        let paused_count = db.mark_running_as_paused().unwrap();
        assert_eq!(paused_count, 1);
        assert_eq!(
            db.get_queue_item("q-1").unwrap().unwrap().status,
            QueueStatus::Paused
        );

        db.update_queue_status("q-1", QueueStatus::Completed, None)
            .unwrap();
        let cleared = db.clear_finished_queue().unwrap();
        assert_eq!(cleared, 1);
        assert!(db.list_queue().unwrap().is_empty());
    }

    #[test]
    fn history_search_mode_filter_and_file_exists() {
        let db = Database::open_in_memory().unwrap();
        let existing_path = std::env::temp_dir().join(format!("clipo-hist-{}.mp4", uuid::Uuid::new_v4()));
        std::fs::write(&existing_path, b"clipo").unwrap();

        let now = Utc::now().to_rfc3339();
        db.insert_history_item(&HistoryItem {
            id: "h-1".to_string(),
            url: "https://example.com/a".to_string(),
            title: "Rust Tutorial".to_string(),
            author: Some("Crab Dev".to_string()),
            thumbnail: None,
            duration: Some(300.0),
            mode: DownloadMode::Video,
            format_note: Some("1080p".to_string()),
            container: Some("mp4".to_string()),
            file_path: existing_path.to_string_lossy().to_string(),
            file_size: Some(5),
            file_exists: false, // should be recomputed dynamically on read
            completed_at: now.clone(),
        })
        .unwrap();

        db.insert_history_item(&HistoryItem {
            id: "h-2".to_string(),
            url: "https://example.com/b".to_string(),
            title: "Ambient Track".to_string(),
            author: Some("Synth Artist".to_string()),
            thumbnail: None,
            duration: Some(180.0),
            mode: DownloadMode::Audio,
            format_note: Some("flac".to_string()),
            container: Some("flac".to_string()),
            file_path: "Z:\\definitely-nonexistent\\track.flac".to_string(),
            file_size: Some(1000),
            file_exists: true, // should be recomputed dynamically as false
            completed_at: now,
        })
        .unwrap();

        let all = db.list_history(None, None).unwrap();
        assert_eq!(all.len(), 2);

        let h1 = db.get_history_item("h-1").unwrap().unwrap();
        assert!(h1.file_exists);
        let h2 = db.get_history_item("h-2").unwrap().unwrap();
        assert!(!h2.file_exists);

        let only_audio = db.list_history(None, Some("audio")).unwrap();
        assert_eq!(only_audio.len(), 1);
        assert_eq!(only_audio[0].id, "h-2");

        let searched = db.list_history(Some("Crab"), Some("all")).unwrap();
        assert_eq!(searched.len(), 1);
        assert_eq!(searched[0].id, "h-1");

        db.delete_history_item("h-1").unwrap();
        assert_eq!(db.list_history(None, None).unwrap().len(), 1);
        db.clear_history().unwrap();
        assert!(db.list_history(None, None).unwrap().is_empty());

        let _ = std::fs::remove_file(&existing_path);
    }

    #[test]
    fn legacy_failed_100_percent_rows_are_sanitized() {
        let db = Database::open_in_memory().unwrap();
        let now = Utc::now().to_rfc3339();
        {
            let conn = db.lock().unwrap();
            conn.execute(
                "INSERT INTO queue_items (
                    id, url, title, mode, status, percent, speed, eta,
                    downloaded_bytes, total_bytes, output_dir, request_json, log_tail_json,
                    created_at, updated_at
                 ) VALUES (?1, ?2, ?3, 'video', 'failed', 100.0, '4.0MiB/s', '00:00',
                           519232073, 519232073, 'Downloads/Clipo', '{}', '[]', ?4, ?4)",
                params!["legacy-failed-1", "https://example.com/v", "Legacy Video", now],
            )
            .unwrap();
            conn.execute(
                "INSERT INTO queue_items (
                    id, url, title, mode, status, percent,
                    downloaded_bytes, total_bytes, output_dir, request_json, log_tail_json,
                    created_at, updated_at
                 ) VALUES (?1, ?2, ?3, 'video', 'failed', 100.0,
                           0, 1000, 'Downloads/Clipo', '{}', '[]', ?4, ?4)",
                params!["legacy-failed-2", "https://example.com/v2", "Legacy Video 2", now],
            )
            .unwrap();
        }

        // First verify read-time sanitization in row_to_queue_item before migration runs.
        let read_sanitized_1 = db.get_queue_item("legacy-failed-1").unwrap().unwrap();
        assert_eq!(read_sanitized_1.percent, 99.0);
        assert!(read_sanitized_1.percent < 100.0);
        assert!(read_sanitized_1.total_bytes.is_none());

        let read_sanitized_2 = db.get_queue_item("legacy-failed-2").unwrap().unwrap();
        assert_eq!(read_sanitized_2.percent, 0.0);
        assert_eq!(read_sanitized_2.total_bytes, Some(1000));

        // Now verify idempotent init_schema migration resets legacy rows cleanly.
        db.init_schema().unwrap();
        let migrated_1 = db.get_queue_item("legacy-failed-1").unwrap().unwrap();
        assert_eq!(migrated_1.percent, 0.0);
        assert_eq!(migrated_1.downloaded_bytes, 0);
        assert!(migrated_1.total_bytes.is_none());
        assert!(migrated_1.speed.is_none());
        assert!(migrated_1.eta.is_none());

        let migrated_2 = db.get_queue_item("legacy-failed-2").unwrap().unwrap();
        assert_eq!(migrated_2.percent, 0.0);
        assert_eq!(migrated_2.downloaded_bytes, 0);
        assert!(migrated_2.total_bytes.is_none());
    }

    #[test]
    fn mark_running_as_paused_clears_speed_and_eta() {
        let db = Database::open_in_memory().unwrap();
        let now = Utc::now().to_rfc3339();
        let item = QueueItem {
            id: "q-pause".to_string(),
            url: "https://example.com/vp".to_string(),
            title: "Running Video".to_string(),
            author: None,
            thumbnail: None,
            duration: Some(120.0),
            mode: DownloadMode::Video,
            status: QueueStatus::Running,
            phase: None,
            phase_started_at: None,
            percent: 55.0,
            speed: Some("3.5MiB/s".to_string()),
            eta: Some("00:10".to_string()),
            downloaded_bytes: 550,
            total_bytes: Some(1000),
            output_dir: "Downloads/Clipo".to_string(),
            output_path: None,
            error_message: None,
            request_json: "{}".to_string(),
            log_tail: vec![],
            created_at: now.clone(),
            updated_at: now,
        };
        db.upsert_queue_item(&item).unwrap();

        let affected = db.mark_running_as_paused().unwrap();
        assert_eq!(affected, 1);

        let paused = db.get_queue_item("q-pause").unwrap().unwrap();
        assert_eq!(paused.status, QueueStatus::Paused);
        assert!(paused.speed.is_none());
        assert!(paused.eta.is_none());
    }
}
