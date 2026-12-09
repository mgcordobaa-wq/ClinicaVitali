export class ErrorApi extends Error {
  constructor(estado, mensaje) {
    super(mensaje);
    this.estado = estado;
  }
}

function fecha(valor) {
  if (valor.slice(0, 4) < "1000" || !/^\d{4}-\d{2}-\d{2}$/.test(valor)) return false;
  const dia = new Date(valor + 'T00:00:00Z');
  return Number.isFinite(dia.getTime()) && dia.toISOString().slice(0, 10) === valor;
}

const texto = valor => valor.length > 0 && valor.length <= 500;
const correo = valor => valor.length <= 320 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(valor);
const telefono = valor => /^[+\d][\d ()-]{5,23}$/.test(valor);
const opciones = (...valores) => valor => valores.includes(valor);
const id = valor => Number.isSafeInteger(valor) && valor > 0;

export const modelos = {
  pacientes: {
    nombre: texto, cedula: texto, fecha_nacimiento: fecha,
    genero: opciones('Masculino', 'Femenino', 'Otro'), direccion: texto,
    telefono, correo, estado_clinico: texto, fecha_registro: fecha
  },
  medicos: {
    nombre: texto, cedula_profesional: texto, especialidad: texto,
    telefono, correo, horario_consulta: texto, estado: opciones('Activo', 'Inactivo')
  },
  citas: {
    id_paciente: id, id_medico: id, fecha, hora: v => /^([01]\d|2[0-3]):[0-5]\d$/.test(v),
    especialidad: texto, estado: opciones('Confirmada', 'Cancelada', 'Pendiente')
  }
};

export function validar(tipo, entrada, anterior) {
  if (!entrada || typeof entrada !== 'object' || Array.isArray(entrada))
    throw new ErrorApi(400, 'Se requiere un objeto JSON.');
  const modelo = modelos[tipo];
  const registro = { ...anterior };
  for (const [campo, valor] of Object.entries(entrada)) {
    if (!Object.hasOwn(modelo, campo)) throw new ErrorApi(400, 'Campo desconocido o de solo lectura: ' + campo);
    if (anterior && valor === null) continue;
    registro[campo] = typeof valor === 'string' ? valor.trim() : valor;
  }
  for (const [campo, regla] of Object.entries(modelo)) {
    const valor = registro[campo];
    const tipoEsperado = regla === id ? 'number' : 'string';
    if (typeof valor !== tipoEsperado || !regla(valor)) throw new ErrorApi(400, 'Campo inválido o faltante: ' + campo);
  }
  return registro;
}
