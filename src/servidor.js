import { fileURLToPath } from 'node:url';
import { crearApi } from './api.js';

const motor = process.env.VITALI_ALMACEN || 'mysql';
const puerto = Number(process.env.PORT || 3000);
let origen;
if (motor === 'mysql') {
  const { conectarMySQL, serviciosMySQL } = await import('./mysql.js');
  const pool = conectarMySQL();
  origen = serviciosMySQL(pool);
  try {
    for (const tabla of ['pacientes', 'medicos', 'citas']) await pool.query('SELECT id FROM ' + tabla + ' LIMIT 0');
  } catch (error) {
    await pool.end();
    throw new Error('Revise la conexión MySQL y ejecute sql/esquema.sql. ' + error.message);
  }
} else if (motor === 'json') {
  origen = fileURLToPath(new URL('../datos/clinica.json', import.meta.url));
} else throw new Error('VITALI_ALMACEN debe ser mysql o json.');

crearApi(origen, process.env.VITALI_USUARIO, process.env.VITALI_CLAVE)
  .listen(puerto, '127.0.0.1', () => console.log('Clínica Vitali (' + motor + ') disponible en http://127.0.0.1:' + puerto + '/api/pacientes'));
