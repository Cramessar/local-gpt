/** @type {import('next').NextConfig} */
module.exports = {
  reactStrictMode: true,
  poweredByHeader: false,
  ...(process.env.LOCALGPT_STATIC_EXPORT === "1"
    ? { output: "export", images: { unoptimized: true } }
    : {}),
};
