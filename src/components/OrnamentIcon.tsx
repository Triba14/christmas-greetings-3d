import type { SimboloOrnamento } from "../biglietti";

interface OrnamentIconProps {
  symbol: SimboloOrnamento;
  className?: string;
}

export function OrnamentIcon({ symbol, className = "w-7 h-7" }: OrnamentIconProps) {
  if (symbol === "pino") {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M16 4 L9 14 H13 L7 22 H25 L19 14 H23 Z" />
        <line x1="16" y1="22" x2="16" y2="28" />
      </svg>
    );
  }

  if (symbol === "fiocco") {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        className={className}
        aria-hidden="true"
      >
        <line x1="16" y1="4" x2="16" y2="28" />
        <line x1="5.6" y1="10" x2="26.4" y2="22" />
        <line x1="26.4" y1="10" x2="5.6" y2="22" />
        <path d="M13.5 6.5 L16 9 L18.5 6.5 M13.5 25.5 L16 23 L18.5 25.5" />
      </svg>
    );
  }

  if (symbol === "luna") {
    return (
      <svg
        viewBox="0 0 32 32"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        aria-hidden="true"
      >
        <path d="M21.5 22.5A9.5 9.5 0 0 1 11.5 6.2a9.5 9.5 0 1 0 14.3 12.6 8 8 0 0 1-4.3 3.7z" />
        <circle cx="22" cy="9" r="1" fill="currentColor" stroke="none" />
      </svg>
    );
  }

  return (
    <svg
      viewBox="0 0 32 32"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      className={className}
      aria-hidden="true"
    >
      <path d="M16 3 L18.4 13.6 L29 16 L18.4 18.4 L16 29 L13.6 18.4 L3 16 L13.6 13.6 Z" />
      <circle cx="16" cy="16" r="1.4" fill="currentColor" stroke="none" />
    </svg>
  );
}
