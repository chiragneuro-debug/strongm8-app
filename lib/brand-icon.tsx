import { ImageResponse } from "next/og";

// PLACEHOLDER app icon (home-screen / install icon), drawn at request time.
// Replace with the real logo artwork when the rebrand is ready.
export function brandIcon(size: number) {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#2B4C7E",
          color: "white",
          fontSize: size * 0.42,
          fontWeight: 800,
          letterSpacing: -size * 0.02,
        }}
      >
        M<span style={{ color: "#E08A3C" }}>8</span>
      </div>
    ),
    { width: size, height: size }
  );
}
