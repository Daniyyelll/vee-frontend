/**
 * URL of a file from `public/`. Development serves those files from the site
 * root; a theme build serves them from the WordPress theme folder
 * (`/wp-content/themes/vee/dist/`), which Vite exposes as `BASE_URL`.
 */
export function publicAsset(path: string): string {
  return `${import.meta.env.BASE_URL}${path.replace(/^\/+/, "")}`;
}
