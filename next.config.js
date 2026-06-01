/** @type {import('next').NextConfig} */
const nextConfig = {
  outputFileTracingRoot: __dirname,
  env: {
    NEXT_PUBLIC_ADSENSE_CLIENT:
      process.env.NEXT_PUBLIC_ADSENSE_CLIENT ||
      process.env.NEXT_PUBLIC_ADSENSE_CLIENT_ID ||
      process.env.ADSENSE_CLIENT_ID ||
      "",
    NEXT_PUBLIC_ANILIST_API_KEY:
      process.env.NEXT_PUBLIC_ANILIST_API_KEY ||
      process.env.ANILIST_API_KEY ||
      ""
  },
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "**" }
    ]
  }
};

module.exports = nextConfig;
