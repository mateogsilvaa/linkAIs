Haz «Cuentas claras», una web para repartir los gastos de un viaje entre amigos. Sin dependencias ni servidor: HTML, CSS y módulos de JavaScript que funcionan al servir la carpeta. La interfaz, en español.

Lógica, en `src/cuentas.js`, con el dinero siempre en céntimos enteros:
- `repartir(centimos, partes)`: `partes` es `{ Ana: 1, Luis: 2 }`. Devuelve cuánto toca a cada uno en proporción. La suma tiene que ser exacta: los céntimos que sobren van a quienes tengan mayor resto y, si empatan, por orden alfabético.
- `saldos(personas, gastos)`: cada gasto es `{ id, concepto, centimos, paga, partes, fecha }`. Devuelve `{ Ana: 1250, Luis: -1250 }`; positivo, si le deben.
- `liquidar(saldos)`: lista de `{ de, a, centimos }` que deja a todos a cero, con como mucho una transferencia menos que personas con saldo distinto de cero.
- `leerImporte(texto)`: `"12,50"`, `"12.5"`, `"1.234,56"` y `"1234,56 €"` a céntimos; `null` si no es un importe positivo válido.

Datos, en `src/datos.js`:
- `aCSV(gastos)` y `deCSV(texto)`: ida y vuelta sin perder nada, aunque el concepto lleve comas, comillas, tildes o saltos de línea. Un CSV mal formado lanza un error que dice en qué línea.
- `guardar(estado, almacen)` y `cargar(almacen)`: con un `almacen` como `localStorage`. Si lo guardado está roto, `cargar` devuelve un viaje vacío, `{ nombre: '', personas: [], gastos: [] }`, sin lanzar.

Pantalla, en `index.html`:
- Poner nombre al viaje, añadir y quitar personas, y no dejar quitar a quien tenga gastos.
- Añadir, editar y borrar gastos, eligiendo quién paga y entre quiénes se reparte, a partes iguales o por pesos.
- Ver el saldo de cada uno con barras a izquierda y derecha del cero, y quién tiene que pagar a quién.
- Exportar e importar CSV. Un botón carga un viaje de ejemplo desde `datos/ejemplo.json`.
- Se guarda solo. Se ve bien y se usa bien en un móvil de 375 px y en el ordenador, en claro y en oscuro, y con el teclado.

Además: pruebas en `test/` para la lógica y los datos, que pasen con `npm test`; `datos/ejemplo.json`, con 5 personas y 12 gastos creíbles; y `docs/guia.md`, una guía de uso corta para quien no sabe de ordenadores.
