import type { CSSProperties } from "react";

interface IconProps {
  name: string;
  filled?: boolean;
  size?: number;
  className?: string;
  ariaHidden?: boolean;
  title?: string;
}

export function Icon({
  name,
  filled = false,
  size = 20,
  className = "",
  ariaHidden = true,
  title,
}: IconProps) {
  const style: CSSProperties = {
    fontSize: `${size}px`,
    width: `${size}px`,
    height: `${size}px`,
  };
  return (
    <span
      className={`material-symbols-rounded${filled ? " filled" : ""} ${className}`}
      style={style}
      aria-hidden={ariaHidden}
      title={title}
    >
      {name}
    </span>
  );
}
