import { createServer } from 'node:http';
import { createHash, timingSafeEqual } from 'node:crypto';
import { ErrorApi } from './modelos.js';
import { Almacen, ServicioPacientes, ServicioMedicos, ServicioCitas } from './servicios.js';

const huella = texto => createHash('sha256').update(texto).digest();
async function cuerpo(req) {
  if (req.headers['content-type']?.split(';')[0].trim().toLowerCase() !== 'application/json')
    throw new ErrorApi(415, 'Use Content-Type: application/json.');
  const partes = [];
  let bytes = 0;
  for await (const parte of req) {
    bytes += parte.length;
    if (bytes > 65536) throw new ErrorApi(413, 'El cuerpo supera los 64 KiB.');
    partes.push(parte);
  }
  try { return JSON.parse(Buffer.concat(partes).toString('utf8')); }
  catch { throw new ErrorApi(400, 'JSON mal formado.'); }
}
function serviciosJSON(archivo) {
  const almacen = new Almacen(archivo);
  return { pacientes: new ServicioPacientes(almacen), medicos: new ServicioMedicos(almacen), citas: new ServicioCitas(almacen) };
}

export function crearApi(origen, usuario, clave) {
  if (!usuario || usuario.includes(':') || !clave) throw new Error('Configure VITALI_USUARIO (sin dos puntos) y VITALI_CLAVE.');
  const credencial = huella(Buffer.from(usuario + ':' + clave).toString('base64'));
  const servicios = typeof origen === "string" ? serviciosJSON(origen) : origen;
  return createServer(async (req, res) => {
    function enviar(estado, dato) {
      res.writeHead(estado, { ...(estado === 204 ? {} : {'Content-Type': 'application/json; charset=utf-8'}), 'Cache-Control': 'no-store' });
      res.end(estado === 204 ? undefined : JSON.stringify(dato));
    }
    try {
      const token = /^Basic ([A-Za-z0-9+/]+=*)$/i.exec(req.headers.authorization || '');
      if (!token || !timingSafeEqual(huella(token[1]), credencial)) {
        res.setHeader('WWW-Authenticate', 'Basic realm="Vitali", charset="UTF-8"');
        throw new ErrorApi(401, 'Se requieren credenciales válidas.');
      }
      const ruta = new URL(req.url, 'http://localhost').pathname.replace(/\/$/, '');
      const busqueda = /^\/api\/pacientes\/cedula\/([^/]+)$/.exec(ruta);
      const recurso = /^\/api\/(pacientes|medicos|citas)(?:\/([1-9]\d*))?$/.exec(ruta);
      if (!recurso && !busqueda) throw new ErrorApi(404, 'Ruta no encontrada.');
      const id = recurso?.[2] ? Number(recurso[2]) : undefined;
      const permitidos = busqueda ? ['GET'] : id === undefined ? ['GET','POST'] : ['GET','PUT','DELETE'];
      if (!permitidos.includes(req.method)) {
        res.setHeader('Allow', permitidos.join(', '));
        throw new ErrorApi(405, 'Método no permitido.');
      }
      if (busqueda) {
        let cedula;
        try { cedula = decodeURIComponent(busqueda[1]); } catch { throw new ErrorApi(400, 'Cédula mal codificada.'); }
        return enviar(200, await servicios.pacientes.porCedula(cedula));
      }
      const servicio = servicios[recurso[1]];
      switch (req.method) {
        case 'GET': return enviar(200, await (id === undefined ? servicio.listar() : servicio.obtener(id)));
        case 'POST': {
          const nuevo = await servicio.guardar(await cuerpo(req));
          res.setHeader('Location', ruta + '/' + nuevo.id);
          return enviar(201, nuevo);
        }
        case 'PUT': return enviar(200, await servicio.guardar(await cuerpo(req), id));
        case 'DELETE': await servicio.eliminar(id); return enviar(204);
      }
    } catch (error) {
      if (!(error instanceof ErrorApi)) console.error(error.message);
      enviar(error.estado || 500, { error: error.estado ? error.message : 'Error interno.' });
    }
  });
}
