# 🏎️ Carspotting PWA

Una webapp / PWA ligera para el registro y consulta de avistamientos de vehículos.

## Usuarios
- 🇫🇷 **Afrenchcarspotter**
- 🎯 **Lonkyon**

## Características
- **Selector de perfil** — guardado en `localStorage`
- **📋 Table Editor** — datos en tiempo real desde Supabase, búsqueda en vivo, filtros por spotter/rareza/estado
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
```

Luego abre **http://localhost:3000** en el navegador.

> ⚠️ El Service Worker requiere `http://localhost` o `https://`. Abrir el HTML directamente como `file://` no registrará el SW (la app funciona igual, pero sin caché offline).

## Supabase

### Tabla requerida: `carspotting`

| Columna           | Tipo      | Notas                     |
|-------------------|-----------|---------------------------|
| `id`              | int8 PK   | auto-increment            |
| `marca`           | text      |                           |
| `modelo`          | text      |                           |
| `version`         | text      | nullable                  |
| `generacion`      | text      | nullable                  |
| `edicion_limitada`| text      | nullable (nombre edición) |
| `motor`           | text      | nullable                  |
| `color`           | text      | nullable                  |
| `donde`           | text      |                           |
| `parking`         | text      | nullable                  |
| `matricula`       | text      | **UNIQUE**, nullable      |
| `fecha`           | date      |                           |
| `rareza`          | float/num | decimal 1.0–10.0          |
| `subido`          | text      | 'stories', 'post', null   |
| `comentario`      | text      | nullable                  |
| `dudas_o_falso`   | bool      | default false             |
| `created_at`      | timestamptz | default now()           |
| `spotter`         | text      |                           |

### Tabla: `chat_messages` (Supabase Realtime)

| Columna      | Tipo        | Notas           |
|--------------|-------------|-----------------|
| `id`         | int8 PK     | auto-increment  |
| `created_at` | timestamptz | default now()   |
| `spotter`    | text        | nombre perfil   |
| `mensaje`    | text        | texto mensaje   |

### Tabla: `notes` (Bloc compartido)

| Columna      | Tipo        | Notas                 |
|--------------|-------------|-----------------------|
| `id`         | int8 PK     | registro único id=1   |
| `updated_at` | timestamptz | default now()         |
| `content`    | text        | texto de las notas    |

### Función RPC requerida

```sql
CREATE OR REPLACE FUNCTION execute_sql_query(query_text TEXT)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  result JSONB;
  trimmed_query TEXT;
BEGIN
  trimmed_query := LOWER(TRIM(query_text));
  IF trimmed_query LIKE 'select%' THEN
    EXECUTE 'SELECT json_agg(t) FROM (' || RTRIM(query_text, ';') || ') t' INTO result;
    RETURN COALESCE(result, '[]'::JSONB);
  ELSE
    EXECUTE query_text;
    RETURN jsonb_build_object('status', 'success', 'message', 'Comando SQL ejecutado correctamente.');
  END IF;
END;
$$;
```

### Row Level Security (RLS)

Si tienes RLS activado, añade una política de acceso anónimo:

```sql
-- Lectura pública
CREATE POLICY "anon_read" ON carspotting FOR SELECT USING (true);
-- Escritura pública (ajusta según tus necesidades de seguridad)
CREATE POLICY "anon_insert" ON carspotting FOR INSERT WITH CHECK (true);
CREATE POLICY "anon_update" ON carspotting FOR UPDATE USING (true);
CREATE POLICY "anon_delete" ON carspotting FOR DELETE USING (true);
```

## Archivos

```
carspotting-pwa/
├── index.html      ← Shell HTML con las 3 pestañas
├── style.css       ← Dark theme, glassmorphism, animaciones
├── app.js          ← Lógica completa (Supabase, filtros, formularios)
├── manifest.json   ← PWA manifest
├── sw.js           ← Service Worker (cache offline)
├── icon-porsche-192.png    ← Icono PWA
├── icon-porsche-512.png    ← Icono PWA (alta resolución)
└── README.md
```
