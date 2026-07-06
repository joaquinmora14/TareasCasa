# MoraTareas (versión pública, multi-familia)

App para repartir las tareas del hogar sin discutir a quién le toca: sortea
según puntos acumulados, deja pedir cambios con acuerdo, y lleva un ranking.

A diferencia de la versión original, este repo no es para una sola familia:
cualquiera puede registrarse, y después **crear su propia familia** (se le
da un código de 4 dígitos) o **unirse a una existente** con ese código. Cada
familia ve únicamente sus propios datos.

## 1) Crear el proyecto de Supabase

1. Andá a [supabase.com](https://supabase.com) → New project.
2. Cuando esté listo, andá a **SQL Editor → New query**, pegá **todo** el
   contenido de [`supabase/schema.sql`](./supabase/schema.sql) y tocá Run.
   Es un solo archivo, corre de punta a punta sobre un proyecto vacío.
3. Andá a **Authentication → Providers** y confirmá que Email esté
   habilitado. Si no querés que la gente tenga que confirmar su mail antes
   de entrar, desactivá "Confirm email" (Authentication → Settings).
4. Andá a **Database → Replication** y habilitá Realtime para estas tablas
   (para que los cambios se vean solos en todas las pantallas, sin
   refrescar a mano): `tasks`, `profiles`, `exclusions`, `completions`,
   `point_adjustments`, `task_transfers`, `task_assignments`.
5. Copiá la URL y la `anon key` del proyecto (Project Settings → API).

## 2) Configurar el proyecto localmente

```bash
npm install
cp .env.example .env.local
# completá .env.local con la URL y la anon key del paso anterior
npm run dev
```

Abrí `http://localhost:3000`.

## 3) Cómo funciona el flujo de familias

- Al registrarte, primero pone tu nombre.
- Después, la única pantalla posible es **crear una familia nueva** (te da
  un código de 4 dígitos para compartir) o **unirte con un código** que ya
  tengas. No hay forma de ver ni listar otras familias.
- Una vez adentro, esa asociación queda guardada en la base (no en el
  celular): si cerrás la app, cambiás de celu, o entrás desde otro
  navegador, vas a seguir estando en la misma familia.
- El código de tu familia se muestra siempre arriba de la pantalla, y
  también en Ajustes, para invitar a alguien más cuando quieras.
- Al crear la familia también definís un "código de administrador": se
  pide para eliminar a un integrante (acción sensible, en Ajustes).

## 4) Deploy

Este proyecto está pensado para desplegarse en [Vercel](https://vercel.com):
importá el repo, configurá las mismas dos variables de entorno
(`NEXT_PUBLIC_SUPABASE_URL` y `NEXT_PUBLIC_SUPABASE_ANON_KEY`) en el panel
del proyecto, y listo.

## Stack

- [Next.js](https://nextjs.org) (App Router) + React
- [Supabase](https://supabase.com) (Postgres + Auth + Realtime)
- Sin backend propio: el cliente habla directo con Supabase; toda la
  seguridad (que cada familia solo vea y edite lo suyo) está garantizada
  por Row Level Security y funciones `security definer` en Postgres — ver
  `supabase/schema.sql` para el detalle.
