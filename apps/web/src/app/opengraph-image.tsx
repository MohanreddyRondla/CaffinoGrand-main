import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { ImageResponse } from "next/og";

export const alt = "Caffino Grand";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// The original logo (gold on transparent), unchanged, centred on brand green.
const logo = `data:image/png;base64,${await readFile(join(process.cwd(), "public/brand/logo-stacked.png"), "base64")}`;

export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div style={{ display: "flex", width: "100%", height: "100%", alignItems: "center", justifyContent: "center", background: "#3F7256" }}>
        {/* eslint-disable-next-line @next/next/no-img-element -- ImageResponse renders plain img */}
        <img src={logo} alt="" height={500} width={300} />
      </div>
    ),
    size,
  );
}
