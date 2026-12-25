import clipoLogoUrl from "../../assets/logo.png";

interface ClipoLogoProps {
  size?: number;
  className?: string;
}

export function ClipoLogo({ size = 36, className = "" }: ClipoLogoProps) {
  return (
    <img
      src={clipoLogoUrl}
      alt="Clipo"
      width={size}
      height={size}
      draggable={false}
      className={`object-contain select-none ${className}`}
    />
  );
}
