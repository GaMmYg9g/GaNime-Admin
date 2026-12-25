
"use strict";

// =============================================
// GaNime Admin - CONEXIÓN SUPABASE
// =============================================

import CONFIG from "./config.js";

if (
  !window.supabase ||
  typeof window.supabase.createClient !== "function"
) {
  throw new Error(
    "No se pudo cargar la librería de Supabase."
  );
}

const { createClient } = window.supabase;

export const db = createClient(
  CONFIG.supabase.url,
  CONFIG.supabase.anonKey,
  {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: true
    },

    global: {
      headers: {
        "X-Client-Info": "ganime-admin"
      }
    }
  }
);

// =============================================
// MENSAJES DE ERROR
// =============================================

export function errorMessage(error) {
  if (!error) {
    return "Ha ocurrido un error inesperado.";
  }

  if (typeof error === "string") {
    return error;
  }

  return error.message ||
    error.details ||
    "No se pudo completar la operación.";
}

// =============================================
// COMPROBAR ADMINISTRADOR
// =============================================

export async function comprobarAdministrador() {
  try {
    const { data, error } = await db.rpc("is_admin");

    if (error) {
      return {
        correcto: false,
        esAdmin: false,
        mensaje: errorMessage(error)
      };
    }

    return {
      correcto: true,
      esAdmin: data === true,
      mensaje: data === true
        ? "Administrador autorizado."
        : "Esta cuenta no tiene permisos administrativos."
    };

  } catch (error) {
    return {
      correcto: false,
      esAdmin: false,
      mensaje: errorMessage(error)
    };
  }
}

// =============================================
// OBTENER SESIÓN
// =============================================

export async function obtenerSesion() {
  const { data, error } = await db.auth.getSession();

  if (error) {
    throw error;
  }

  return data.session;
}

// =============================================
// CERRAR SESIÓN
// =============================================

export async function cerrarSesion() {
  const { error } = await db.auth.signOut();

  if (error) {
    throw error;
  }
}

export default db;
