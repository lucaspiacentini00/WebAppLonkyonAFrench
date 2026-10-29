# 🏎️ Carspotting PWA

Una webapp / PWA ligera para el registro, verificación y consulta de avistamientos de vehículos.

## Usuarios
- 🇫🇷 **Afrenchcarspotter** (Valor predeterminado)
- 🎯 **Lonkyon**

## Características
- **Selector de perfil** — guardado en `localStorage`
- **📋 Table Editor** — datos en tiempo real desde Supabase, búsqueda en vivo, filtros por spotter/rareza/estado
- **🔍 Verificación & Búsqueda Rápida** — consulta de datos/matrículas e integración directa con Google para fichas técnicas (`"ficha técnica"` añadido automáticamente)
- **➕ Nuevo Spot** — formulario completo, detección de matrícula duplicada (error `23505`)
- **💻 SQL Console** — queries libres vía RPC `execute_sql_query`, resultados renderizados como tabla

## Stack
- HTML5 + Tailwind CSS (CDN) + Vanilla JS
- Supabase JS v2 (UMD CDN)
- PWA (manifest + Service Worker)

## Arrancar en local

```bash
# Opción 1 – npx serve (sin instalación)
npx serve .

# Opción 2 – live-server
npx live-server --port=3000

# Opción 3 – Python
python -m http.server 3000
