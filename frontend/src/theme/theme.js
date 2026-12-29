// Which app theme the phone shows, from Settings › Appearance.
// The server stores 'dark' or 'light' (lib/routes.mjs validates it) and creates new
// accounts with 'dark', so anything else falls back to the same default.
export const THEMES=Object.freeze({light:'light',dark:'dark'});
export const DEFAULT_THEME=THEMES.dark;

/** CSS class for .phone-environment that selects the --app-* tokens in tokens.css. */
export function themeClass(settings){
  const theme=Object.values(THEMES).includes(settings?.theme)?settings.theme:DEFAULT_THEME;
  return 'theme-'+theme;
}
