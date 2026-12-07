# Parches de CI pendientes de aplicar

La integracion de GitHub usada para este PR no tiene permiso para modificar
`.github/workflows/*`: GitHub restringe esa escritura a tokens con el permiso
`workflows`. Por eso los dos workflows actualizados van como parche aqui.

## Como aplicarlos

```bash
git apply docs/ci-patches/android.yml.patch
git apply docs/ci-patches/web.yml.patch
```

## Que cambian

### android.yml

- `pull_request` como disparador: los cambios de Android se validan antes de merge.
- `permissions: contents: read` en vez de los permisos por defecto.
- Los secrets pasan por `env:` en vez de interpolarse en `run:`.
- El build usa `GEMINI_API_KEY=PLACEHOLDER_CI_BUILD` en vez de la clave real, y un paso verifica que la clave no aparezca dentro del build.
- `retention-days` de 30 a 7.
- Instala el wrapper verificado y usa `./gradlew` en vez del Gradle global.

### web.yml

- `npm ci` con el lockfile y la cache de npm.
- `npm run lint` como paso propio.
- `npm run check` en vez de solo `npm test`.
- `node-version-file: .nvmrc` en vez de `22` flotante.