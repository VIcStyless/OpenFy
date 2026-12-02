import Link from "next/link";
import "./globals.css";

export default function NotFound() {
  return (
    <div className="aurora grid min-h-dvh place-items-center p-6 text-center">
      <div className="space-y-4">
        <p className="text-8xl font-black text-gradient">404</p>
        <h1 className="text-2xl font-bold">This track skipped out.</h1>
        <p className="text-muted">The page you&apos;re looking for doesn&apos;t exist or was removed.</p>
        <Link href="/" className="inline-flex h-10 items-center rounded-full bg-fg px-5 text-sm font-semibold text-bg">Back home</Link>
      </div>
    </div>
  );
}
