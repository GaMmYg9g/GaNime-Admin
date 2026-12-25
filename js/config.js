
"use strict";

// =============================================
// GaNime Admin - CONFIGURACIÓN
// =============================================

export const CONFIG = {
  nombre: "GaNime Admin",

  supabase: {
    url: "https://wbergmluahrtkxuzziri.supabase.co",

    anonKey: "sb_publishable_bY7r0ohJaRosMi28SKEqaA_YnVe8As1"
  },

  storage: {
    bucket: "anime-images",
    maxFileSize: 5 * 1024 * 1024,

    allowedTypes: [
      "image/jpeg",
      "image/png",
      "image/webp",
      "image/avif"
    ]
  },

  apariencia: {
    colorPrincipal: "#9b5cff",
    colorSecundario: "#ed65c5",
    tema: "oscuro"
  }
};

export default CONFIG;
