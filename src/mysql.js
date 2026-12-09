import { readFileSync } from 'node:fs';
import mysql from 'mysql2/promise';
import { ErrorApi, modelos, validar } from './modelos.js';

export function conectarMySQL() {
  if (!process.env.MYSQL_USER || !process.env.MYSQL_PASSWORD)
    throw new Error('Configure MYSQL_USER y MYSQL_PASSWORD.');
  return mysql.createPool({
    host: process.env.MYSQL_HOST || '127.0.0.1',
    port: Number(process.env.MYSQL_PORT || 3306),
    database: process.env.MYSQL_DATABASE || 'clinica_vitali',
    user: process.env.MYSQL_USER,
    password: process.env.MYSQL_PASSWORD,
    serverPublicKey: process.env.MYSQL_PUBLIC_KEY ? readFileSync(process.env.MYSQL_PUBLIC_KEY) : undefined,
    dateStrings: true, charset: 'utf8mb4', connectionLimit: 8
  });
}

function traducir(error, tabla) {
  switch (error.code) {
    case 'ER_DUP_ENTRY':
      return new ErrorApi(409, tabla === 'citas' ? 'El médico o paciente ya tiene una cita a esa hora.' : 'La identificación ya está registrada.');
    case 'ER_NO_REFERENCED_ROW_2': return new ErrorApi(400, 'La cita requiere un paciente y un médico registrados.');
    case 'ER_ROW_IS_REFERENCED_2': return new ErrorApi(409, 'Existen citas asociadas al registro.');
    default: return error;
  }
}

class ServicioMySQL {
  constructor(tabla, pool) {
    this.tabla = tabla;
    this.pool = pool;
    this.campos = Object.keys(modelos[tabla]);
    this.columnas = ['id', ...this.campos.map(c => c === 'hora' ? "TIME_FORMAT(hora, '%H:%i') AS hora" : c)].join(', ');
  }
  async listar() {
    const [filas] = await this.pool.execute('SELECT ' + this.columnas + ' FROM ' + this.tabla + ' ORDER BY id');
    return filas;
  }
  async obtener(id, conexion = this.pool, bloquear = false) {
    const sql = 'SELECT ' + this.columnas + ' FROM ' + this.tabla + ' WHERE id = ?' + (bloquear ? ' FOR UPDATE' : '');
    const [filas] = await conexion.execute(sql, [id]);
    if (!filas.length) throw new ErrorApi(404, 'Registro no encontrado.');
    return filas[0];
  }
  async porCedula(cedula) {
    const [filas] = await this.pool.execute('SELECT ' + this.columnas + ' FROM pacientes WHERE cedula = ?', [cedula]);
    if (!filas.length) throw new ErrorApi(404, 'Paciente no encontrado.');
    return filas[0];
  }
  async guardar(entrada, id) {
    const conexion = await this.pool.getConnection();
    try {
      await conexion.beginTransaction();
      const anterior = id === undefined ? undefined : await this.obtener(id, conexion, true);
      const fila = validar(this.tabla, entrada, anterior);
      const valores = this.campos.map(c => fila[c]);
      if (anterior) {
        const asignaciones = this.campos.map(c => c + ' = ?').join(', ');
        await conexion.execute('UPDATE ' + this.tabla + ' SET ' + asignaciones + ' WHERE id = ?', [...valores, id]);
      } else {
        const marcadores = this.campos.map(() => '?').join(', ');
        const sql = 'INSERT INTO ' + this.tabla + ' (' + this.campos.join(', ') + ') VALUES (' + marcadores + ')';
        const [resultado] = await conexion.execute(sql, valores);
        id = resultado.insertId;
      }
      const resultado = await this.obtener(id, conexion);
      await conexion.commit();
      return resultado;
    } catch (error) {
      await conexion.rollback();
      throw traducir(error, this.tabla);
    } finally { conexion.release(); }
  }
  async eliminar(id) {
    try {
      const [r] = await this.pool.execute('DELETE FROM ' + this.tabla + ' WHERE id = ?', [id]);
      if (!r.affectedRows) throw new ErrorApi(404, 'Registro no encontrado.');
    } catch (error) { throw traducir(error, this.tabla); }
  }
}
export function serviciosMySQL(pool) {
  return Object.fromEntries(Object.keys(modelos).map(tabla => [tabla, new ServicioMySQL(tabla, pool)]));
}
