CREATE DATABASE IF NOT EXISTS clinica_vitali CHARACTER SET utf8mb4 COLLATE utf8mb4_bin;
USE clinica_vitali;

CREATE TABLE IF NOT EXISTS pacientes (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(500) NOT NULL,
  cedula VARCHAR(500) NOT NULL UNIQUE,
  fecha_nacimiento DATE NOT NULL,
  genero ENUM('Masculino','Femenino','Otro') NOT NULL,
  direccion VARCHAR(500) NOT NULL,
  telefono VARCHAR(24) NOT NULL,
  correo VARCHAR(320) NOT NULL,
  estado_clinico VARCHAR(500) NOT NULL,
  fecha_registro DATE NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS medicos (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  nombre VARCHAR(500) NOT NULL,
  cedula_profesional VARCHAR(500) NOT NULL UNIQUE,
  especialidad VARCHAR(500) NOT NULL,
  telefono VARCHAR(24) NOT NULL,
  correo VARCHAR(320) NOT NULL,
  horario_consulta VARCHAR(500) NOT NULL,
  estado ENUM('Activo','Inactivo') NOT NULL
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS citas (
  id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  id_paciente INT UNSIGNED NOT NULL,
  id_medico INT UNSIGNED NOT NULL,
  fecha DATE NOT NULL,
  hora TIME NOT NULL,
  especialidad VARCHAR(500) NOT NULL,
  estado ENUM('Confirmada','Cancelada','Pendiente') NOT NULL,
  -- NULL permite repetir un horario cancelado. El valor 1 reserva el turno.
  turno_activo TINYINT GENERATED ALWAYS AS (IF(estado = 'Cancelada', NULL, 1)) STORED,
  UNIQUE KEY horario_medico (id_medico, fecha, hora, turno_activo),
  UNIQUE KEY horario_paciente (id_paciente, fecha, hora, turno_activo),
  FOREIGN KEY (id_paciente) REFERENCES pacientes(id),
  FOREIGN KEY (id_medico) REFERENCES medicos(id)
) ENGINE=InnoDB;
