# 🏎️ Carspotting PWA

Una webapp / PWA ligera para el registro, verificación y consulta de avistamientos de vehículos.

## Usuarios
- 🇫🇷 **Afrenchcarspotter** (Valor predeterminado)
- 🎯 **Lonkyon**

## Características
- **Selector de perfil** — guardado en `localStorage`
- **📋 Table Editor** — datos en tiempo real desde Supabase, búsqueda en vivo, filtros por spotter/rareza/estado
- **🔍 Verificación & Búsqueda Rápida** — consulta de matrículas/vehículos ya registrados (muestra fecha, spotter, ubicación, color y **matrícula**) e integración directa con Google para fichas técnicas (`"ficha técnica"` añadido automáticamente)
- **➕ Nuevo Spot** — formulario completo, detección de matrícula duplicada (error `23505`)
- **💻 SQL Console** — queries libres vía RPC `execute_sql_query`, resultados renderizados como tabla

## Stack
- HTML5 + Tailwind CSS (CDN) + Vanilla JS
- Supabase JS v2 (UMD CDN)
- PWA (manifest + Service Worker)

## Arrancar en local

```bash
# Opción rápida con el script del package.json (Puerto 3333)
npm start

# Opción 2 – npx serve
npx serve . -p 3333

# Opción 3 – Python
python -m http.server 3333
