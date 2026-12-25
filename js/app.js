
"use strict";

// =============================================
// GaNime Admin - CONTROL DE ACCESO
// =============================================

import {
  db,
  comprobarAdministrador,
  errorMessage
} from "./supabase.js";

// =============================================
// ELEMENTOS
// =============================================

const $ = (id) => document.getElementById(id);

const loginForm = $("login-form");
const emailInput = $("email");
const passwordInput = $("password");
const loginButton = $("login-button");
const loginMessage = $("login-message");
const togglePassword = $("toggle-password");

// =============================================
// MENSAJES
// =============================================

function mostrarMensaje(mensaje, tipo = "error") {
  loginMessage.textContent = mensaje;
  loginMessage.className = `login-message ${tipo}`;
}

function limpiarMensaje() {
  loginMessage.textContent = "";
  loginMessage.className = "login-message";
}

// =============================================
// ESTADO DEL BOTÓN
// =============================================

function establecerCargando(cargando) {
  loginButton.disabled = cargando;

  loginButton.querySelector("span:first-child").textContent =
    cargando ? "Comprobando acceso..." : "Iniciar sesión";

  loginButton.querySelector(".button-arrow").textContent =
    cargando ? "…" : "→";
}

// =============================================
// COMPROBAR PERMISOS
// =============================================

async function verificarAcceso() {
  const resultado = await comprobarAdministrador();

  if (!resultado.correcto || !resultado.esAdmin) {
    await db.auth.signOut();

    return false;
  }

  return true;
}

// =============================================
// INICIO DE SESIÓN
// =============================================

async function iniciarSesion(event) {
  event.preventDefault();

  limpiarMensaje();

  const email = emailInput.value.trim();
  const password = passwordInput.value;

  if (!email || !password) {
    mostrarMensaje(
      "Introduce tu correo y contraseña."
    );
    return;
  }

  establecerCargando(true);

  try {
    const { data, error } = await db.auth.signInWithPassword({
      email,
      password
    });

    if (error) {
      throw error;
    }

    if (!data.session || !data.user) {
      throw new Error(
        "No se pudo establecer la sesión."
      );
    }

    const autorizado = await verificarAcceso();

    if (!autorizado) {
      throw new Error(
        "Esta cuenta no está autorizada para acceder a GaNime Admin."
      );
    }

    mostrarMensaje(
      "Acceso autorizado. Preparando el panel...",
      "success"
    );

    /*
      En el siguiente paso conectaremos
      la pantalla principal del administrador.
    */

    window.location.href = "./panel.html";

  } catch (error) {
    mostrarMensaje(errorMessage(error));
    await db.auth.signOut();

  } finally {
    establecerCargando(false);
  }
}

// =============================================
// MOSTRAR / OCULTAR CONTRASEÑA
// =============================================

togglePassword.addEventListener("click", () => {
  const visible = passwordInput.type === "text";

  passwordInput.type = visible
    ? "password"
    : "text";

  togglePassword.textContent = visible
    ? "◉"
    : "◎";

  togglePassword.setAttribute(
    "aria-label",
    visible ? "Mostrar contraseña" : "Ocultar contraseña"
  );
});

// =============================================
// EVENTO DEL FORMULARIO
// =============================================

loginForm.addEventListener("submit", iniciarSesion);

// =============================================
// COMPROBAR SESIÓN EXISTENTE
// =============================================

async function comprobarSesionExistente() {
  try {
    const { data, error } = await db.auth.getSession();

    if (error) {
      throw error;
    }

    if (!data.session) {
      return;
    }

    const autorizado = await verificarAcceso();

    if (autorizado) {
      window.location.href = "./panel.html";
    }

  } catch (error) {
    console.error(
      "Error comprobando sesión:",
      errorMessage(error)
    );
  }
}

comprobarSesionExistente();
