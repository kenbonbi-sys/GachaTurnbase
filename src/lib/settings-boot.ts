// Shared by the server layout and the client settings (kept out of the "use client" file,
// whose exports the server layout cannot read as plain values).
export const SETTINGS_KEY = "animebattle.settings.v1";

/** Tiny inline script for <head>: adds the display classes before React starts. */
export const SETTINGS_BOOT_SCRIPT = `try{var s=JSON.parse(localStorage.getItem(${JSON.stringify(SETTINGS_KEY)})||"{}"),c=document.documentElement.classList;if(s.reduceMotion===true)c.add("reduce-motion");if(s.largeText===true)c.add("large-text")}catch(e){}`;
