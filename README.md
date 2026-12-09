# API de gestión de la Clínica Médica Vitali

Universidad Católica de Costa Rica · IS052 · Análisis y diseño de sistemas

La recepción puede registrar un paciente, localizarlo por cédula y agendar una cita con un médico. Cada cita conserva los identificadores del paciente y del médico. La API expone las operaciones por HTTP y conserva los cambios cuando se reinicia el servidor.

## Ejecutar en Windows con MySQL

Requisitos: Node.js 20.6 o posterior y MySQL Community Server 8.0 o posterior. La modalidad JSON está incluida; MySQL es una opción adicional.

1. Inicie MySQL y ejecute **sql/esquema.sql** desde MySQL Workbench. Esto crea la base `clinica_vitali` y las tablas `pacientes`, `medicos` y `citas`.
2. Cree un usuario exclusivo para la API. Use una contraseña propia y sustitúyala también en `.env`:

~~~sql
CREATE USER 'vitali_app'@'localhost' IDENTIFIED BY 'SU_CLAVE_MYSQL';
GRANT SELECT, INSERT, UPDATE, DELETE ON clinica_vitali.* TO 'vitali_app'@'localhost';
~~~

3. Copie `public_key.pem` desde la carpeta de datos de MySQL a la raíz del proyecto con el nombre `mysql-public_key.pem`. Es una clave pública; no copie la clave privada.
4. Copie `.env.example` a `.env`. Configure `MYSQL_PASSWORD` con la contraseña de `vitali_app` y cambie `VITALI_CLAVE` por una contraseña para la API. `.env` y la clave local se excluyen de Git.
5. Desde la carpeta del proyecto ejecute:

~~~powershell
npm.cmd ci
npm.cmd start
~~~

La API usa MySQL según `VITALI_ALMACEN=mysql` en `.env` y escucha en `http://127.0.0.1:3000`. El inicio verifica la conexión y que existan las tres tablas. La autenticación HTTP Basic usa `VITALI_USUARIO` y `VITALI_CLAVE`.

Para usar el almacén JSON requerido en la modalidad base, cambie `VITALI_ALMACEN=json` en `.env` y reinicie. Los datos se guardan en `datos/clinica.json`; las modalidades JSON y MySQL conservan datos separados.
### Comprobar la cita en MySQL Workbench

Después de crear y confirmar la cita en Postman, ejecute esta consulta. La fila muestra los nombres del paciente y del médico, el estado Confirmada y la hora 09:30:00.

~~~sql
SELECT c.id, p.nombre AS paciente, m.nombre AS medico,
       c.fecha, c.hora, c.especialidad, c.estado
FROM clinica_vitali.citas AS c
JOIN clinica_vitali.pacientes AS p ON p.id = c.id_paciente
JOIN clinica_vitali.medicos AS m ON m.id = c.id_medico
ORDER BY c.id;
~~~

### Modalidad con archivos JSON

Para demostrar el requisito de archivos, detenga la API con Ctrl+C, ejecute `$env:VITALI_ALMACEN = "json"` y luego `npm.cmd start` en la misma ventana. Esta modalidad guarda los registros en datos/clinica.json. Los dos almacenes son independientes. Para volver a los datos de MySQL cambie la variable a mysql y reinicie la API.

## Demostración con Postman

Importe **Vitali.postman_collection.json**. En la colección abra **Variables** e indique su usuario y contraseña como valores locales de **usuario** y **clave**. Guarde los cambios. Todas las peticiones heredan Basic Auth de la colección.

1. En **Pacientes**, ejecute **Crear** y luego **Buscar por cédula**. La respuesta de creación incluye el ID y la colección lo guarda en pacienteId.
2. En **Médicos**, ejecute **Crear**. La colección guarda medicoId. Ambas fichas usan datos ficticios.
3. En **Citas**, ejecute **Crear**. Verá el ID asignado, los vínculos a las fichas, el estado Pendiente y la hora 09:30.
4. Ejecute **Actualizar** en **Citas**. Se envían estado Confirmada y hora nula. La respuesta debe conservar 09:30. Ejecute **Consultar por ID** para comprobarlo.
5. Pruebe **Eliminar** en **Pacientes** mientras exista la cita. Recibirá 409. Para terminar, elimine primero la cita, después el médico y por último el paciente. Ahora puede repetir el recorrido.

Si ya creó las fichas del ejemplo, puede reutilizar sus IDs en las variables de la colección. En una BD vacía cada recurso comienza en 1.

## Referencia de rutas

Todas requieren usuario y contraseña HTTP Basic. Los campos de texto se envían como cadenas. Los identificadores de las relaciones son enteros positivos. POST y PUT requieren Content-Type application/json.

| Operación | Pacientes | Médicos | Citas |
|---|---|---|---|
| Listar (GET) o crear (POST) | /api/pacientes | /api/medicos | /api/citas |
| Consultar (GET), actualizar (PUT) o eliminar (DELETE) | /api/pacientes/{id} | /api/medicos/{id} | /api/citas/{id} |
| Buscar por cédula (GET) | /api/pacientes/cedula/{cedula} | — | — |

**POST.** Todos los campos del ejemplo correspondiente en la carpeta ejemplos son obligatorios. El servicio asigna el ID. La cédula se maneja como texto para conservar ceros iniciales. Las fechas usan AAAA-MM-DD y la hora usa HH:mm en formato de 24 horas. El horario de consulta se registra como texto descriptivo.

| Modelo | Campos de entrada | Opciones |
|---|---|---|
| Paciente | nombre, cedula, fecha_nacimiento, genero, direccion, telefono, correo, estado_clinico, fecha_registro | genero admite Masculino, Femenino u Otro |
| Médico | nombre, cedula_profesional, especialidad, telefono, correo, horario_consulta, estado | estado admite Activo o Inactivo |
| Cita | id_paciente, id_medico, fecha, hora, especialidad, estado | estado admite Confirmada, Cancelada o Pendiente |

**PUT.** Enviar únicamente los cambios. Un campo omitido o con valor null conserva el valor almacenado. Un valor con formato inválido, un campo desconocido o un intento de cambiar id rechaza toda la operación.

**Respuestas.** GET devuelve una lista u objeto con 200. POST devuelve el objeto con 201 y la cabecera Location. PUT devuelve el objeto actualizado con 200. DELETE devuelve 204 sin cuerpo. Los errores llevan la propiedad error con una explicación.

| Código | Situación |
|---|---|
| 400 | Datos inválidos, JSON incorrecto o relación inexistente |
| 401 | Credenciales ausentes o incorrectas |
| 404 | Ruta o registro inexistente |
| 405 | Método incompatible con la ruta |
| 409 | Cédula o licencia duplicada, cita que se cruza a la misma hora o ficha con citas asociadas |
| 413 / 415 | Cuerpo mayor a 64 KiB o tipo de contenido incompatible |

## Diseño y persistencia

El módulo src/api.js autentica la solicitud y selecciona el servicio. src/modelos.js define los campos y valida el registro resultante. src/servicios.js contiene ServicioPacientes, ServicioMedicos y ServicioCitas. Cada servicio reutiliza las operaciones CRUD y aplica sus reglas específicas antes de guardar.

Un paciente y un médico pueden tener muchas citas. Una cita pertenece a un único paciente y a un único médico. Las citas canceladas liberan el horario pero conservan ambas relaciones hasta su eliminación.

MySQL es el motor predeterminado. src/mysql.js utiliza consultas con parámetros, transacciones y bloqueo de la fila al actualizar. Las claves foráneas vinculan las citas con sus fichas. Dos índices únicos impiden reservar el mismo turno activo para un paciente o un médico.

En modalidad JSON, el almacén mantiene tres colecciones y tres contadores en datos/clinica.json. Un solo proceso atiende las solicitudes. Cada operación de escritura lee, valida y sustituye el archivo de forma síncrona mediante un archivo temporal. Los IDs crecen aunque se eliminen registros. La plantilla inicial vacía sí forma parte del repositorio. Los registros de trabajo y las credenciales quedan fuera de Git. La demostración se ejecuta en la interfaz de red local del equipo.

## Ejecutar las pruebas

Desde la carpeta del proyecto ejecute:

~~~powershell
npm.cmd test
~~~

Para repetir la misma batería sobre un MySQL local de pruebas, configure MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD y MYSQL_PUBLIC_KEY en otra ventana de PowerShell con una cuenta de pruebas autorizada para crear y eliminar bases temporales. Ejecute:

~~~powershell
$env:VITALI_TEST_MYSQL = "1"
npm.cmd test
~~~

Cada prueba de MySQL crea una base con prefijo vitali_prueba_ y un identificador aleatorio. Al terminar elimina únicamente esa base. En modo JSON, cada prueba usa un archivo temporal.

Las pruebas levantan la API en un puerto temporal, envían peticiones HTTP. Cubren credenciales, los tres CRUD, búsqueda por cédula, campos nulos y omitidos en PUT, reinicio del servidor, referencias entre modelos, registros duplicados y conflictos de horario.

## Entrega en GitHub

Desde la carpeta que contiene package.json, con Git instalado y un repositorio vacío creado en su cuenta, sustituya URL_DEL_REPOSITORIO por su dirección HTTPS:

~~~powershell
git init -b main
git add .
git commit -m "Implementar API de la Clínica Médica Vitali"
git remote add origin URL_DEL_REPOSITORIO
git push -u origin main
~~~

Entregue la URL de la página principal del repositorio. Si lo mantiene privado, conceda acceso a la cuenta del docente.
