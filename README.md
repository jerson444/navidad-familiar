# Navidad Familiar 🎄

Catálogo web adaptable a celulares con 159 fotografías, votación por cinco colores y una ronda final. No tiene login ni contraseñas: cada familiar escribe su nombre y apellido.

## Contenido

- `public/index.html`, `public/styles.css`, `public/app.js`: aplicación web.
- `public/catalog.json`: catálogo de 159 diseños.
- `public/images/`: fotografías optimizadas en WebP, organizadas por color.
- `public/config.js`: URL y clave pública (anon key) del proyecto Supabase.
- `supabase/setup.sql`: crea las tablas y funciones para registrar votos y consultar estadísticas.

## Importante: modo demostración y votación compartida

La página abre en modo demostración si `config.js` está vacío. En ese modo las votaciones se guardan únicamente en el navegador de ese dispositivo; no se comparten entre familiares.

Para que todos vean las mismas estadísticas y los votos queden centralizados, hay que conectar Supabase siguiendo los pasos siguientes.

## Publicar y conectar (una sola vez)

### 1. Crear la base de datos Supabase

1. Entra a https://supabase.com y crea un proyecto gratuito.
2. Guarda la contraseña de la base de datos en un lugar seguro.
3. Cuando el proyecto esté listo, abre **SQL Editor** y selecciona **New query**.
4. Copia y ejecuta todo el contenido del archivo `supabase/setup.sql`.
5. En **Project Settings → API** copia **Project URL** y **anon / publishable key**.

No uses la `service_role` key en la página. La página solo debe llevar la clave pública anon/publishable.

### 2. Conectar la página

Abre `public/config.js` y reemplaza los valores vacíos:

```js
window.NAVIDAD_CONFIG = {
  supabaseUrl: "https://TU-PROYECTO.supabase.co",
  supabaseAnonKey: "TU-CLAVE-PUBLICA-ANON"
};
```

Guarda el archivo.

### 3. Publicar en Vercel

1. Entra a https://vercel.com y crea una cuenta.
2. Crea un repositorio en GitHub y sube el contenido de esta carpeta (incluidas `public` y `supabase`).
3. En Vercel selecciona **Add New → Project**, importa el repositorio.
4. No necesitas configurar comandos de compilación: es un sitio estático. Deja Build Command vacío y establece Output Directory en `public`.
5. Pulsa **Deploy**. Vercel entregará un enlace para compartir en WhatsApp.

Alternativa sencilla: arrastra la carpeta del proyecto a un despliegue manual compatible con sitios estáticos. Mantén todos los archivos y carpetas en la misma estructura. El contenido que se publica está dentro de `public`.

## Cómo administrar las rondas

La administración se realiza desde Supabase → SQL Editor. No hay panel administrativo ni login, para mantener la página sencilla.

### Ronda 1

Al ejecutar el SQL, la votación inicia en `round1`. Cada persona debe elegir una camiseta Azul, Blanca, Negra, Roja y Verde, y enviar sus cinco selecciones juntas.

### Pasar a la ronda final

Cuando quieras cerrar la primera ronda, consulta los resultados con:

```sql
select color, design_id, count(*) as votos
from public.votes
where stage = 'round1'
group by color, design_id
order by color, votos desc;
```

Escoge el diseño más votado de cada color. Luego actualiza `app_config` con los cinco IDs ganadores. Ejemplo (sustituye los IDs por los reales):

```sql
update public.app_config
set stage = 'final',
    final_options = '["Azul-01","Blanca-01","Negra-01","Roja-01","Verde-01"]'::jsonb,
    updated_at = now()
where id = 1;
```

Los IDs aparecen en las tarjetas como, por ejemplo, **Azul #01**. La página detecta el cambio y muestra la ronda final.

### Cerrar votaciones

```sql
update public.app_config
set stage = 'closed', updated_at = now()
where id = 1;
```

### Reiniciar todo (borra todos los votos)

```sql
truncate public.votes, public.participants restart identity cascade;
update public.app_config
set stage = 'round1', final_options = '[]'::jsonb, updated_at = now()
where id = 1;
```

## Consideraciones

- El nombre normalizado (sin distinguir mayúsculas/minúsculas ni espacios repetidos) se usa como identificador. Una persona puede registrar una sola votación por ronda con ese nombre.
- Sin login ni verificación, el sistema no puede confirmar que una persona sea quien dice ser. Alguien podría usar otro nombre.
- Los resultados públicos muestran cantidades y porcentajes, pero no revelan nombres ni votos individuales.
- Las fotografías tienen un número impreso propio cuando está presente. Además, cada tarjeta recibe un código sencillo por color (`Roja #01`, `Verde #12`, etc.) para poder votar sin confusiones. El orden de esos códigos sigue el orden alfabético de los nombres originales de archivo; la foto original no se modifica.
