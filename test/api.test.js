import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtempSync, rmSync, readFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { randomUUID } from 'node:crypto';
import { once } from 'node:events';
import { crearApi } from '../src/api.js';

const ejemplo = nombre => JSON.parse(readFileSync(new URL('../ejemplos/' + nombre + '.json', import.meta.url)));
const paciente = ejemplo('paciente'), medico = ejemplo('medico'), cita = ejemplo('cita');

async function entorno(t) {
  const dir = mkdtempSync(join(tmpdir(), 'vitali-'));
  const archivo = join(dir, 'clinica.json');
  let servidor, pool, admin;
  const esquema = 'vitali_prueba_' + randomUUID().replaceAll('-', '');
  if (process.env.VITALI_TEST_MYSQL === '1') {
    const { default: mysql } = await import('mysql2/promise');
    const opciones = { host: process.env.MYSQL_HOST || '127.0.0.1', port: Number(process.env.MYSQL_PORT || 3306),
      user: process.env.MYSQL_USER, password: process.env.MYSQL_PASSWORD, dateStrings: true,
      serverPublicKey: process.env.MYSQL_PUBLIC_KEY ? readFileSync(process.env.MYSQL_PUBLIC_KEY) : undefined };
    admin = await mysql.createConnection({ ...opciones, multipleStatements: true });
    await admin.query('CREATE DATABASE ' + esquema + ' CHARACTER SET utf8mb4 COLLATE utf8mb4_bin');
    t.after(async () => {
      try { await pool?.end(); await admin.query('DROP DATABASE ' + esquema); }
      finally { await admin.end(); }
    });
    await admin.query('USE ' + esquema);
    const ddl = readFileSync(new URL('../sql/esquema.sql', import.meta.url), 'utf8');
    await admin.query(ddl.slice(ddl.indexOf('CREATE TABLE')));
    pool = mysql.createPool({ ...opciones, database: esquema });
  }
  async function iniciar() {
    const origen = pool ? (await import('../src/mysql.js')).serviciosMySQL(pool) : archivo;
    servidor = crearApi(origen, 'prueba', 'temporal');
    servidor.listen(0, '127.0.0.1');
    await once(servidor, 'listening');
  }
  const cerrar = () => new Promise(resolve => servidor.close(resolve));
  await iniciar();
  t.after(async () => { await cerrar(); rmSync(dir, { recursive: true }); });
  async function llamar(metodo, ruta, dato, token = 'Basic ' + Buffer.from('prueba:temporal').toString('base64')) {
    const respuesta = await fetch('http://127.0.0.1:' + servidor.address().port + '/api/' + ruta, {
      method: metodo, headers: { Authorization: token, 'Content-Type': 'application/json' },
      body: dato === undefined ? undefined : JSON.stringify(dato)
    });
    return { estado: respuesta.status, valor: respuesta.status === 204 ? null : await respuesta.json() };
  }
  return { llamar, reiniciar: async () => { await cerrar(); await iniciar(); } };
}

test('Autenticación obligatoria y rechazo de contraseña incorrecta', async t => {
  const { llamar } = await entorno(t);
  for (const token of ['', 'Basic ZmFsc286ZmFsc28=']) assert.equal((await llamar('GET','pacientes',undefined,token)).estado,401);
});
test('CRUD, búsquedas, PUT parcial y persistencia al reiniciar', async t => {
  const { llamar, reiniciar } = await entorno(t);
  for (const [tipo, dato] of [['pacientes',paciente],['medicos',medico],['citas',cita]]) {
    const r = await llamar('POST',tipo,dato);
    assert.equal(r.estado,201); assert.equal(r.valor.id,1);
    assert.deepEqual((await llamar('GET',tipo + '/1')).valor,r.valor);
    assert.deepEqual((await llamar('GET',tipo)).valor,[r.valor]);
  }
  assert.equal((await llamar('GET','pacientes/cedula/001000111')).valor.nombre,paciente.nombre);
  for (const [ruta, cambios, original] of [
    ['pacientes/1',{direccion:'San José',nombre:null},paciente],
    ['medicos/1',{telefono:'2000-0123',especialidad:null},medico],
    ['citas/1',ejemplo('confirmar'),cita]
  ]) {
    const r = await llamar('PUT',ruta,cambios);
    assert.equal(r.estado,200);
    const esperada = { ...original, id:1 };
    for (const [k,v] of Object.entries(cambios)) if (v !== null) esperada[k]=v;
    assert.deepEqual(r.valor,esperada);
    await reiniciar();
    assert.deepEqual((await llamar('GET',ruta)).valor,esperada);
  }
  assert.equal((await llamar('DELETE','pacientes/1')).estado,409);
  for (const tipo of ['citas','medicos','pacientes']) {
    assert.equal((await llamar('DELETE',tipo+'/1')).estado,204);
    assert.equal((await llamar('GET',tipo+'/1')).estado,404);
  }
});
test('Integridad, validación y conflictos de horario', async t => {
  const { llamar } = await entorno(t);
  assert.equal((await llamar('POST','citas',cita)).estado,400);
  assert.equal((await llamar('POST','pacientes',{...paciente,fecha_nacimiento:'2001-02-30'})).estado,400);
  assert.equal((await llamar('POST','pacientes',{...paciente,nombre:null})).estado,400);
  const duplicados = await Promise.all([llamar('POST','pacientes',paciente), llamar('POST','pacientes',paciente)]);
  assert.deepEqual(duplicados.map(x=>x.estado).sort(),[201,409]);
  assert.equal((await llamar('POST','medicos',medico)).estado,201);
  const creada = await llamar('POST','citas',cita);
  assert.equal(creada.estado,201);
  const ruta = 'citas/' + creada.valor.id;
  assert.equal((await llamar('POST','citas',cita)).estado,409);
  assert.equal((await llamar('PUT',ruta,{estado:'Completada'})).estado,400);
  assert.equal((await llamar('PUT',ruta,{estado:'Cancelada'})).estado,200);
  assert.equal((await llamar('POST','citas',cita)).estado,201);
  assert.equal((await llamar('PUT','medicos/1',{id:7})).estado,400);
  assert.equal((await llamar('GET','pacientes/cedula/999')).estado,404);
});
