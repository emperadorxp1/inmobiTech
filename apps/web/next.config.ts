import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ["@proptech/geometry-engine"],
  turbopack: { root: path.join(import.meta.dirname, "../..") },
};

export default nextConfig;
