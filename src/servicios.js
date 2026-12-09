import { existsSync, readFileSync, writeFileSync, renameSync } from 'node:fs';
import { ErrorApi, validar } from './modelos.js';

export class Almacen {
  constructor(archivo) {
    this.archivo = archivo;
    if (!existsSync(archivo)) this.guardar(JSON.parse(readFileSync(new URL('../datos/clinica.inicial.json', import.meta.url))));
  }
  leer() { return JSON.parse(readFileSync(this.archivo, 'utf8')); }
  guardar(datos) {
    const temporal = this.archivo + '.tmp';
    writeFileSync(temporal, JSON.stringify(datos, null, 2), { mode: 0o600 });
    renameSync(temporal, this.archivo);
  }
}

class Servicio {
  constructor(tipo, almacen) { this.tipo = tipo; this.almacen = almacen; }
  listar() { return this.almacen.leer()[this.tipo]; }
  obtener(id, filas = this.listar()) {
    const fila = filas.find(r => r.id === id);
    if (!fila) throw new ErrorApi(404, 'Registro no encontrado.');
    return fila;
  }
  comprobar() {}
  guardar(entrada, id) {
    const datos = this.almacen.leer();
    const filas = datos[this.tipo];
    const anterior = id === undefined ? undefined : this.obtener(id, filas);
    const fila = validar(this.tipo, entrada, anterior);
    this.comprobar(fila, datos);
    if (anterior) filas[filas.indexOf(anterior)] = fila;
    else { fila.id = ++datos.secuencias[this.tipo]; filas.push(fila); }
    this.almacen.guardar(datos);
    return fila;
  }
  eliminar(id) {
    const datos = this.almacen.leer();
    const filas = datos[this.tipo];
    const fila = this.obtener(id, filas);
    const clave = { pacientes: 'id_paciente', medicos: 'id_medico' }[this.tipo];
    if (clave && datos.citas.some(c => c[clave] === id)) throw new ErrorApi(409, 'Existen citas asociadas al registro.');
    filas.splice(filas.indexOf(fila), 1);
    this.almacen.guardar(datos);
  }
}
function verificarUnico(fila, filas, campo) {
  if (filas.some(r => r.id !== fila.id && r[campo] === fila[campo])) throw new ErrorApi(409, 'Valor duplicado: ' + campo);
}
export class ServicioPacientes extends Servicio {
  constructor(almacen) { super('pacientes', almacen); }
  porCedula(cedula) {
    const fila = this.listar().find(p => p.cedula === cedula);
    if (!fila) throw new ErrorApi(404, 'Paciente no encontrado.');
    return fila;
  }
  comprobar(fila, datos) { verificarUnico(fila, datos.pacientes, 'cedula'); }
}
export class ServicioMedicos extends Servicio {
  constructor(almacen) { super('medicos', almacen); }
  comprobar(fila, datos) { verificarUnico(fila, datos.medicos, 'cedula_profesional'); }
}
export class ServicioCitas extends Servicio {
  constructor(almacen) { super('citas', almacen); }
  comprobar(fila, datos) {
    if (!datos.pacientes.some(p => p.id === fila.id_paciente) || !datos.medicos.some(m => m.id === fila.id_medico))
      throw new ErrorApi(400, 'La cita requiere un paciente y un médico registrados.');
    const ocupada = datos.citas.some(c => c.id !== fila.id && c.estado !== 'Cancelada' &&
      c.fecha === fila.fecha && c.hora === fila.hora && (c.id_medico === fila.id_medico || c.id_paciente === fila.id_paciente));
    if (fila.estado !== 'Cancelada' && ocupada) throw new ErrorApi(409, 'El médico o paciente ya tiene una cita a esa hora.');
  }
}
