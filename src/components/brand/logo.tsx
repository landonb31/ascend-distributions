import Image from "next/image";
import { cn } from "@/lib/utils";
import { APP_NAME } from "@/lib/constants";

interface LogoProps {
  size?: number;
  className?: string;
  showText?: boolean;
}

export function Logo({ size = 32, className, showText = false }: LogoProps) {
  return (
    <span className={cn("inline-flex items-center gap-2", className)}>
      <Image
        src="/logo.png"
        alt={APP_NAME}
        width={size}
        height={size}
        className="object-contain"
        priority
      />
      {showText && (
        <span className="text-lg font-semibold tracking-wide text-white">{APP_NAME}</span>
      )}
    </span>
  );
}
