import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  /*
   * A server that can be copied into a container on its own.
   *
   * `next build` writes `.next/standalone` with a `server.js` and only the
   * `node_modules` actually reached - which is what keeps the image small
   * enough to rebuild casually. It changes nothing about `next dev`.
   */
  output: 'standalone',

  experimental: {
    serverActions: {
      /*
       * The profile picture goes to the server as a Server Action body, and
       * the default cap on those is 1 MB - which is smaller than a photo
       * straight off a phone. Nothing here is uploaded anywhere: the file is
       * written to this machine and read back from it, so the only reason for
       * a limit would be to make choosing a picture fail.
       */
      bodySizeLimit: '512mb',
    },
  },
};

export default nextConfig;
