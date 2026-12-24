declare module "virtual:app-files" {
  const app: {version: string; files: Record<string, string>};  // the SHA-256 of each file, by its path in the site
  export default app;
}
