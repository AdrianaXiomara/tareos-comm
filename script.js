const HORARIOS = {
  NEXA:      'general',
  PODEROSA:  'general',
  HUARON:    'general',
  VOLCAN:    'general',
  CORONA:    'general',
  SAN_GABAN: 'san_gaban',
};

const NOMBRES_MESES = [
  '', 'ENERO','FEBRERO','MARZO','ABRIL','MAYO','JUNIO',
  'JULIO','AGOSTO','SEPTIEMBRE','OCTUBRE','NOVIEMBRE','DICIEMBRE'
];

const MAPA_VALORES = {
  'T':  'MINA',
  'TD': 'MINA',
  'TN': 'MINA',
  'DL': 'L',
};

// ── Estado de la app ──────────────────────────────────────────

const state = {
  correo: null,
  rhnube: null,
  // Datos cacheados tras lectura para validaciones
  wbCorreo:   null,
  wbPlantilla: null,
  // Resolve de confirmaciones pendientes
  confirmResolve: null,
};

// ── Inicialización ────────────────────────────────────────────

document.addEventListener('DOMContentLoaded', () => {
  document.getElementById('unidad').addEventListener('change', actualizarHorarioBadge);
  actualizarHorarioBadge();

  document.getElementById('input-correo').addEventListener('change', (e) => {
    handleFile('correo', e.target.files[0]);
  });
  document.getElementById('input-rhnube').addEventListener('change', (e) => {
    handleFile('rhnube', e.target.files[0]);
  });

  document.getElementById('btn-process').addEventListener('click', procesarArchivos);
  document.getElementById('btn-nueva').addEventListener('click', nuevaConsulta);

  // Botones de confirmación
  document.getElementById('confirm-yes').addEventListener('click', () => {
    if (state.confirmResolve) { state.confirmResolve(true);  state.confirmResolve = null; }
  });
  document.getElementById('confirm-no').addEventListener('click', () => {
    if (state.confirmResolve) { state.confirmResolve(false); state.confirmResolve = null; }
  });
});

function actualizarHorarioBadge() {
  const unidad = document.getElementById('unidad').value;
  const text = document.getElementById('horario-text');
  if (HORARIOS[unidad] === 'san_gaban') {
    text.textContent = 'Horario: L–V 08:00–17:00 · Sáb 08:00–12:00';
  } else {
    text.textContent = 'Horario: 07:00 – 19:00';
  }
}

// ── Manejo de archivos ────────────────────────────────────────

function handleFile(tipo, file) {
  if (!file) return;
  state[tipo] = file;
  state['wb' + (tipo === 'correo' ? 'Correo' : 'Plantilla')] = null;

  document.getElementById(tipo + '-name').textContent = file.name;
  document.getElementById('drop-' + tipo).classList.add('ready');
  checkReady();
}

function checkReady() {
  document.getElementById('btn-process').disabled = !(state.correo && state.rhnube);
}

function nuevaConsulta() {
  // Resetear archivos
  state.correo  = null;
  state.rhnube  = null;

  ['correo', 'rhnube'].forEach(tipo => {
    document.getElementById(tipo + '-name').textContent = 'Sin archivo seleccionado';
    document.getElementById('drop-' + tipo).classList.remove('ready');
    document.getElementById('input-' + tipo).value = '';
  });

  // Ocultar secciones de resultado y reporte
  document.getElementById('results-card').style.display  = 'none';
  document.getElementById('report-card').style.display   = 'none';
  document.getElementById('downloads').style.display     = 'none';
  document.getElementById('btn-nueva').style.display     = 'none';
  document.getElementById('confirm-block').style.display = 'none';
  document.getElementById('log-box').innerHTML           = '';
  document.getElementById('report-body').innerHTML       = '';

  checkReady();

  // Scroll al tope
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Diálogo de confirmación (inline, no usa window.confirm) ───

/**
 * Muestra el bloque de confirmación con un mensaje personalizado
 * y devuelve una Promise<boolean> que resuelve cuando el usuario
 * hace clic en "Continuar" o "Cancelar".
 */
function pedirConfirmacion(htmlMensaje) {
  return new Promise((resolve) => {
    state.confirmResolve = resolve;
    document.getElementById('confirm-msg').innerHTML = htmlMensaje;
    document.getElementById('confirm-block').style.display = '';
    document.getElementById('confirm-block').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }).finally(() => {
    document.getElementById('confirm-block').style.display = 'none';
  });
}

/**
 * Muestra un error bloqueante con solo el botón "Entendido".
 * Al hacer clic limpia todo y vuelve al inicio.
 */
function mostrarErrorBloqueo(htmlMensaje) {
  return new Promise((resolve) => {
    state.confirmResolve = resolve;
    document.getElementById('confirm-msg').innerHTML = htmlMensaje;
    // Ocultar botón "Continuar", mostrar solo "Cancelar" renombrado
    document.getElementById('confirm-yes').style.display = 'none';
    document.getElementById('confirm-no').textContent    = 'Entendido — volver al inicio';
    document.getElementById('confirm-block').style.display = '';
    document.getElementById('confirm-block').scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }).finally(() => {
    document.getElementById('confirm-block').style.display  = 'none';
    document.getElementById('confirm-yes').style.display    = '';
    document.getElementById('confirm-no').textContent       = 'Cancelar proceso';
    nuevaConsulta();
  });
}

async function procesarArchivos() {
  const btn       = document.getElementById('btn-process');
  const resultsCard = document.getElementById('results-card');
  const logBox    = document.getElementById('log-box');
  const downloads = document.getElementById('downloads');
  const reportCard = document.getElementById('report-card');

  // Reset UI
  logBox.innerHTML   = '';
  downloads.style.display = 'none';
  resultsCard.style.display = '';
  reportCard.style.display  = 'none';
  document.getElementById('confirm-block').style.display = 'none';
  document.getElementById('report-body').innerHTML = '';

  btn.disabled    = true;
  btn.textContent = 'Procesando...';

  const unidad = document.getElementById('unidad').value;
  const mes    = parseInt(document.getElementById('mes').value);
  const anio   = parseInt(document.getElementById('anio').value);

  log(`Unidad: ${unidad} · ${NOMBRES_MESES[mes]} ${anio}`, 'info');

  try {
    // 1. Leer archivos
    const [wbCorreo, wbPlantilla] = await Promise.all([
      leerXlsx(state.correo),
      leerXlsx(state.rhnube),
    ]);
    log('✓ Archivos leídos', 'ok');

    // 2. Extraer datos crudos para validaciones
    const { rawCorreo, headerRowCorreo, dniColCorreo, diasColsCorreo } = extraerRawCorreo(wbCorreo);
    const { rawPlantilla, dniColPlantilla, headerFechas }              = extraerRawPlantilla(wbPlantilla);

    // 3. Validar DNIs
    const erroresCorreo    = validarDnis(rawCorreo,    headerRowCorreo + 1, dniColCorreo,    'Correo de tareos');
    const erroresPlantilla = validarDnis(rawPlantilla, 1,                   dniColPlantilla, 'RH NUBE');

    if (erroresCorreo.length > 0 || erroresPlantilla.length > 0) {
      mostrarReporte([...erroresCorreo, ...erroresPlantilla]);
    }

    // 4. Verificar duplicados — preguntar si continuar
    const dupCorreo    = erroresCorreo.filter(e    => e.tipo === 'duplicado');
    const dupPlantilla = erroresPlantilla.filter(e => e.tipo === 'duplicado');

    if (dupCorreo.length > 0) {
      const items = dupCorreo.map(e =>
        `<li><strong>DNI ${e.dni}</strong> — fila(s) ${e.filas.join(', ')} — ${e.nombre}</li>`
      ).join('');
      const continuar = await pedirConfirmacion(
        `<strong>Correo de tareos:</strong> se encontraron ${dupCorreo.length} DNI(s) duplicado(s):<ul>${items}</ul>
         Se usará la <strong>primera aparición</strong> de cada DNI. ¿Deseas continuar de todas formas?`
      );
      if (!continuar) {
        log('✗ Proceso cancelado por el usuario', 'error');
        document.getElementById('btn-nueva').style.display = '';
        btn.disabled = false;
        btn.textContent = 'Procesar archivos';
        checkReady();
        return;
      }
    }

    if (dupPlantilla.length > 0) {
      const items = dupPlantilla.map(e =>
        `<li><strong>DNI ${e.dni}</strong> — fila(s) ${e.filas.join(', ')} — ${e.nombre}</li>`
      ).join('');
      const continuar = await pedirConfirmacion(
        `<strong>RH NUBE:</strong> se encontraron ${dupPlantilla.length} DNI(s) duplicado(s):<ul>${items}</ul>
         Se procesarán <strong>todas las filas</strong> con ese DNI. ¿Deseas continuar de todas formas?`
      );
      if (!continuar) {
        log('✗ Proceso cancelado por el usuario', 'error');
        document.getElementById('btn-nueva').style.display = '';
        btn.disabled = false;
        btn.textContent = 'Procesar archivos';
        checkReady();
        return;
      }
    }

    // 5. Parsear correo → mapeo dni → {dia, nombre}
    const mapeoCorreo = construirMapeoCorreo(rawCorreo, headerRowCorreo, dniColCorreo, diasColsCorreo);
    log(`✓ Correo: ${Object.keys(mapeoCorreo).length} trabajadores`, 'ok');

    // 6. Validaciones cruzadas entre RH NUBE y correo
    const headers          = rawPlantilla[0];
    const nombresColIdx    = headers.findIndex(h => String(h).toUpperCase().trim() === 'NOMBRES');
    const apellidosColIdx  = headers.findIndex(h => String(h).toUpperCase().trim() === 'APELLIDOS');

    const conflictosDni    = []; // mismo nombre, DNI distinto

    // Construir índice inverso del correo: nombre normalizado → {dni, nombreOriginal}
    const indiceNombreCorreo = {};
    for (const [dni, entrada] of Object.entries(mapeoCorreo)) {
      const norm = normalizarNombre(entrada.nombre);
      if (norm) indiceNombreCorreo[norm] = { dni, nombre: entrada.nombre };
    }

    for (let i = 1; i < rawPlantilla.length; i++) {
      const row = rawPlantilla[i];
      const dniRH = limpiarDni(row[dniColPlantilla]);
      if (!esDniPeruano(dniRH)) continue;

      const nombreRH = [
        apellidosColIdx >= 0 ? String(row[apellidosColIdx] || '').trim() : '',
        nombresColIdx   >= 0 ? String(row[nombresColIdx]   || '').trim() : '',
      ].filter(Boolean).join(' ');

      const entradaCorreo = mapeoCorreo[dniRH];

      if (entradaCorreo) {
        // mismo DNI → la advertencia leve de nombre ya se maneja en llenarPlantilla
      } else {
        // DNI no encontrado en correo → buscar por similitud de nombre
        if (!nombreRH) continue;
        const normRH = normalizarNombre(nombreRH);
        let mejorMatch = null, mejorSim = 0;
        for (const [normCorreo, entrada] of Object.entries(indiceNombreCorreo)) {
          const s = similitudNombres(normRH, normCorreo);
          if (s > mejorSim) { mejorSim = s; mejorMatch = entrada; }
        }
        if (mejorSim >= UMBRAL_SIMILITUD && mejorMatch && mejorMatch.dni !== dniRH) {
          conflictosDni.push({
            fila: i + 1,
            dniRH, nombreRH: nombreRH || '—',
            dniCorreo:    mejorMatch.dni,
            nombreCorreo: mejorMatch.nombre || '—',
          });
        }
      }
    }

    // Bloquear si hay conflictos de DNI (mismo nombre, DNI distinto)
    if (conflictosDni.length > 0) {
      const items = conflictosDni.map(c =>
        `<li>
          Fila ${c.fila} — <em>${c.nombreRH}</em><br>
          RH NUBE: DNI <strong>${c.dniRH}</strong> · Correo: DNI <strong>${c.dniCorreo}</strong>
        </li>`
      ).join('');
      await mostrarErrorBloqueo(
        `⚠ El mismo trabajador aparece con DNIs distintos en ambos archivos. Por favor corrige el DNI y vuelve a procesar.<ul>${items}</ul>`
      );
      document.getElementById('btn-nueva').style.display = '';
      btn.disabled = false; btn.textContent = 'Procesar archivos'; checkReady(); return;
    }

    // 7. Llenar plantilla
    const { wbDias, filas, quincenaDetectada } =
      llenarPlantilla(rawPlantilla, wbPlantilla, mapeoCorreo, headerFechas, dniColPlantilla);
    log(`✓ Quincena detectada: ${quincenaDetectada === 1 ? '1ra (días 1–15)' : '2da (día 16–fin)'}`, 'ok');

    // 8. Generar marcaciones
    const wbHoras = generarMarcaciones(filas, headerFechas, dniColPlantilla, unidad, mes, anio);

    // 8. Preparar descargas
    const sufijo = `${unidad} ${NOMBRES_MESES[mes]} ${anio}`;
    descargar(wbDias,  `DÍAS - TAREO COMM - ${sufijo}.xlsx`,  'dl-dias');
    descargar(wbHoras, `HORAS - TAREO COMM - ${sufijo}.xlsx`, 'dl-horas');

    downloads.style.display = '';
    document.getElementById('btn-nueva').style.display = '';
    log('🎉 Proceso completado con éxito', 'ok');

  } catch (err) {
    log('✗ Error: ' + err.message, 'error');
    console.error(err);
  }

  btn.disabled    = false;
  btn.textContent = 'Procesar archivos';
  checkReady();
}

// ── Lectura de Excel ──────────────────────────────────────────

function leerXlsx(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (e) => {
      try {
        const wb = XLSX.read(e.target.result, { type: 'array', cellDates: true });
        resolve(wb);
      } catch (err) {
        reject(new Error(`No se pudo leer "${file.name}": ${err.message}`));
      }
    };
    reader.onerror = () => reject(new Error(`Error leyendo "${file.name}"`));
    reader.readAsArrayBuffer(file);
  });
}

// ── Extracción de datos crudos ────────────────────────────────

function extraerRawCorreo(wb) {
  const ws  = wb.Sheets[wb.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });

  let headerRow = -1, dniCol = -1;
  for (let i = 0; i < Math.min(raw.length, 8); i++) {
    for (let j = 0; j < raw[i].length; j++) {
      if (String(raw[i][j]).toUpperCase().trim() === 'DNI') {
        headerRow = i; dniCol = j; break;
      }
    }
    if (headerRow >= 0) break;
  }
  if (headerRow < 0) throw new Error('No se encontró la columna "DNI" en el correo de tareos.');

  const headers = raw[headerRow];
  const diasCols = {};
  for (let j = 0; j < headers.length; j++) {
    const h = String(headers[j]).trim().replace(/\.0$/, '');
    if (/^\d+$/.test(h)) diasCols[parseInt(h)] = j;
  }

  // Detectar también columna de nombre en el correo para el reporte
  let nombreCol = -1;
  const NOMBRE_KEYS = ['APELLIDOS Y NOMBRES','APELLIDO Y NOMBRES','DM','NOMBRE'];
  for (let j = 0; j < headers.length; j++) {
    const h = String(headers[j]).toUpperCase().trim();
    if (NOMBRE_KEYS.some(k => h.includes(k)) && j !== dniCol) { nombreCol = j; break; }
  }

  return { rawCorreo: raw, headerRowCorreo: headerRow, dniColCorreo: dniCol, diasColsCorreo: diasCols, nombreColCorreo: nombreCol };
}

function extraerRawPlantilla(wb) {
  const ws  = wb.Sheets[wb.SheetNames[0]];
  const raw = XLSX.utils.sheet_to_json(ws, { header: 1, defval: '' });
  const headers = raw[0];

  const dniColIdx = headers.findIndex(h =>
    String(h).toUpperCase().replace(/\s+/g, ' ').trim().includes('NÚMERO DE DOCUMENTO') ||
    String(h).toUpperCase().replace(/\s+/g, ' ').trim().includes('NUMERO DE DOCUMENTO')
  );
  if (dniColIdx < 0) throw new Error('No se encontró "Número de documento" en la plantilla RH NUBE.');

  const headerFechas = [];
  for (let j = 0; j < headers.length; j++) {
    const h = headers[j];
    let fecha = null;
    if (h instanceof Date) {
      fecha = h;
    } else if (typeof h === 'number' && h > 40000) {
      fecha = new Date(Math.round((h - 25569) * 86400 * 1000));
    } else if (typeof h === 'string' && /\d{1,2}\/\d{1,2}\/\d{4}/.test(h)) {
      const [d, m, y] = h.split('/').map(Number);
      fecha = new Date(y, m - 1, d);
    }
    if (fecha) headerFechas.push({ col: j, fecha, dia: fecha.getDate() });
  }
  if (headerFechas.length === 0) throw new Error('No se encontraron columnas de fecha en la plantilla RH NUBE.');

  return { rawPlantilla: raw, dniColPlantilla: dniColIdx, headerFechas };
}

// ── Validación de DNIs ────────────────────────────────────────

/**
 * Recorre las filas de datos (desde startRow) y detecta:
 *   - DNIs con formato inválido (no exactamente 8 dígitos)
 *   - DNIs duplicados dentro del mismo archivo
 *
 * Devuelve array de objetos error:
 *   { tipo: 'invalido'|'duplicado', fuente, dni, filas: [n,...], nombre }
 */
function validarDnis(raw, startRow, dniCol, fuente) {
  const vistos   = {};  // dni → [{ fila, nombre }]
  const errores  = [];
  const invalidos = [];

  for (let i = startRow; i < raw.length; i++) {
    const row    = raw[i];
    const dniRaw = limpiarDni(row[dniCol]);
    if (dniRaw === '') continue;

    const nombre = obtenerNombreFila(row, dniCol);

    if (!esDniPeruano(dniRaw)) {
      invalidos.push({ tipo: 'invalido', fuente, dni: dniRaw, filas: [i + 1], nombre });
      continue;
    }

    if (!vistos[dniRaw]) {
      vistos[dniRaw] = [{ fila: i + 1, nombre }];
    } else {
      vistos[dniRaw].push({ fila: i + 1, nombre });
    }
  }

  // Armar errores de duplicados
  for (const [dni, ocurrencias] of Object.entries(vistos)) {
    if (ocurrencias.length > 1) {
      errores.push({
        tipo:   'duplicado',
        fuente,
        dni,
        filas:  ocurrencias.map(o => o.fila),
        nombre: ocurrencias[0].nombre,
      });
    }
  }

  return [...invalidos, ...errores];
}

/**
 * Intenta obtener un nombre descriptivo de la fila para el reporte.
 * Busca la celda no-numérica más larga fuera de la columna DNI.
 */
function obtenerNombreFila(row, dniCol) {
  let mejor = '';
  for (let j = 0; j < row.length; j++) {
    if (j === dniCol) continue;
    const v = String(row[j] || '').trim();
    if (v.length > mejor.length && isNaN(Number(v)) && !/^\d+\/\d+/.test(v)) mejor = v;
  }
  return mejor || '—';
}

// ── Reporte de errores ────────────────────────────────────────

function mostrarReporte(errores) {
  const card = document.getElementById('report-card');
  const body = document.getElementById('report-body');
  body.innerHTML = '';

  // Agrupar por fuente y tipo
  const grupos = {};
  for (const e of errores) {
    const key = e.fuente + '|' + e.tipo;
    if (!grupos[key]) grupos[key] = { fuente: e.fuente, tipo: e.tipo, items: [] };
    grupos[key].items.push(e);
  }

  for (const grupo of Object.values(grupos)) {
    const seccion = document.createElement('div');
    seccion.className = 'report-section';

    const titulo = document.createElement('div');
    titulo.className = 'report-section-title';
    const tipoLabel = grupo.tipo === 'duplicado' ? 'DNIs duplicados' : 'DNIs inválidos';
    titulo.textContent = `${grupo.fuente} — ${tipoLabel} (${grupo.items.length})`;
    seccion.appendChild(titulo);

    const tabla = document.createElement('table');
    tabla.className = 'report-table';
    tabla.innerHTML = `
      <thead>
        <tr>
          <th>Fila(s)</th>
          <th>DNI</th>
          <th>Nombre / descripción</th>
          <th>Problema</th>
        </tr>
      </thead>`;
    const tbody = document.createElement('tbody');

    for (const item of grupo.items) {
      const tr = document.createElement('tr');
      const problema = item.tipo === 'duplicado'
        ? `Aparece ${item.filas.length} veces`
        : 'Formato inválido (se esperan 8 dígitos)';
      tr.innerHTML = `
        <td>${item.filas.join(', ')}</td>
        <td><code>${item.dni}</code></td>
        <td>${item.nombre}</td>
        <td class="report-problem">${problema}</td>`;
      tbody.appendChild(tr);
    }

    tabla.appendChild(tbody);
    seccion.appendChild(tabla);
    body.appendChild(seccion);
  }

  card.style.display = '';
  card.scrollIntoView({ behavior: 'smooth', block: 'start' });
}

// ── Construcción del mapeo del correo ─────────────────────────

function construirMapeoCorreo(raw, headerRow, dniCol, diasCols) {
  const mapeo  = {};
  const headers = raw[headerRow];

  // Detectar columna de nombre en el correo
  const NOMBRE_KEYS = ['APELLIDOS Y NOMBRES', 'APELLIDO Y NOMBRES', 'NOMBRES', 'DM'];
  let nombreCol = -1;
  for (let j = 0; j < headers.length; j++) {
    const h = String(headers[j]).toUpperCase().trim();
    if (NOMBRE_KEYS.some(k => h.includes(k)) && j !== dniCol) { nombreCol = j; break; }
  }

  for (let i = headerRow + 1; i < raw.length; i++) {
    const row = raw[i];
    const dni = limpiarDni(row[dniCol]);
    if (!esDniPeruano(dni)) continue;
    if (mapeo[dni]) continue; // primera aparición

    const dias = {};
    for (const [dia, col] of Object.entries(diasCols)) {
      const val = String(row[col] || '').trim().toUpperCase();
      if (val !== '') dias[parseInt(dia)] = val;
    }
    const nombre = nombreCol >= 0 ? String(row[nombreCol] || '').trim() : '';
    mapeo[dni] = { dias, nombre };
  }
  return mapeo;
}

// ── Llenado de plantilla RH NUBE ─────────────────────────────

function llenarPlantilla(raw, wb, mapeoCorreo, headerFechas, dniColIdx) {
  const dias = headerFechas.map(f => f.dia);
  const quincenaDetectada = Math.max(...dias) <= 15 ? 1 : 2;

  let actualizados     = 0;
  const sinCoincidencia = [];

  // Detectar columnas de nombre y apellido en la plantilla para el reporte
  const headers = raw[0];
  const nombresColIdx   = headers.findIndex(h => String(h).toUpperCase().trim() === 'NOMBRES');
  const apellidosColIdx = headers.findIndex(h => String(h).toUpperCase().trim() === 'APELLIDOS');

  const discrepanciasNombre = [];

  const filas = raw.map((row, i) => {
    if (i === 0) return [...row];

    const dni = limpiarDni(row[dniColIdx]);
    if (!esDniPeruano(dni)) return [...row];

    const entradaCorreo = mapeoCorreo[dni];
    if (!entradaCorreo) {
      const nombre    = nombresColIdx   >= 0 ? String(row[nombresColIdx]   || '').trim() : '';
      const apellidos = apellidosColIdx >= 0 ? String(row[apellidosColIdx] || '').trim() : '';
      const nombreCompleto = [apellidos, nombre].filter(Boolean).join(', ') || '—';
      sinCoincidencia.push({ dni, nombre: nombreCompleto, fila: i + 1 });
      return [...row];
    }

    // Comparar nombre del RH NUBE con el del correo
    const nombreRH = [
      apellidosColIdx >= 0 ? String(row[apellidosColIdx] || '').trim() : '',
      nombresColIdx   >= 0 ? String(row[nombresColIdx]   || '').trim() : '',
    ].filter(Boolean).join(' ').toUpperCase();

    const nombreCorreo = entradaCorreo.nombre.toUpperCase();

    if (nombreRH && nombreCorreo && similitudNombres(nombreRH, nombreCorreo) < UMBRAL_SIMILITUD) {
      discrepanciasNombre.push({
        dni,
        fila: i + 1,
        nombreRH:     [apellidosColIdx >= 0 ? String(row[apellidosColIdx] || '').trim() : '',
                       nombresColIdx   >= 0 ? String(row[nombresColIdx]   || '').trim() : '']
                      .filter(Boolean).join(', ') || '—',
        nombreCorreo: entradaCorreo.nombre || '—',
      });
    }

    const nuevaFila = [...row];
    for (const { col, dia } of headerFechas) {
      const celdaActual = String(row[col] || '').trim();
      if (celdaActual !== '') continue;

      const valCorreo = entradaCorreo.dias[dia];
      if (!valCorreo) continue;

      nuevaFila[col] = transformarValor(valCorreo);
      actualizados++;
    }
    return nuevaFila;
  });

  if (sinCoincidencia.length > 0) {
    log(`⚠ ${sinCoincidencia.length} trabajador(es) en la plantilla sin datos en el correo:`, 'warn');
    sinCoincidencia.forEach(({ dni, nombre, fila }) => {
      log(`   · Fila ${fila} — DNI ${dni} — ${nombre}`, 'warn');
    });
  }

  if (discrepanciasNombre.length > 0) {
    log(`⚠ ${discrepanciasNombre.length} discrepancia(s) de nombre para el mismo DNI:`, 'warn');
    discrepanciasNombre.forEach(({ dni, fila, nombreRH, nombreCorreo }) => {
      log(`   · Fila ${fila} — DNI ${dni}`, 'warn');
      log(`     RH NUBE: ${nombreRH}`, 'warn');
      log(`     Correo:  ${nombreCorreo}`, 'warn');
    });
  }

  const wbSalida = XLSX.utils.book_new();
  const wsSalida = XLSX.utils.aoa_to_sheet(filas);
  XLSX.utils.book_append_sheet(wbSalida, wsSalida, wb.SheetNames[0]);
  return { wbDias: wbSalida, filas, quincenaDetectada };
}

function transformarValor(valRaw) {
  const v = String(valRaw).toUpperCase().trim();
  if (v in MAPA_VALORES) return MAPA_VALORES[v];
  return v;
}

// ── Generación de marcaciones biométricas ────────────────────

function generarMarcaciones(filas, headerFechas, dniColIdx, unidad, mes, anio) {
  const horarioTipo = HORARIOS[unidad] || 'general';
  const marcaciones = [];

  for (let i = 1; i < filas.length; i++) {
    const row = filas[i];
    const dni = limpiarDni(row[dniColIdx]);
    if (!esDniPeruano(dni)) continue;

    for (const { col, dia } of headerFechas) {
      const estado = String(row[col] || '').trim().toUpperCase();
      if (estado !== 'MINA') continue;

      const fechaStr  = `${anio}-${pad(mes)}-${pad(dia)}`;
      const diaSemana = new Date(anio, mes - 1, dia).getDay();
      const { hIn, hOut } = getHorario(horarioTipo, diaSemana);

      const base = {
        identificador_biometrico: dniParaMarcacion(dni),
        apellidos:         '',
        nombres:           '',
        fecha:             fechaStr,
        serie_dispositivo: '',
        temperatura:       '',
        foto:              '',
      };
      marcaciones.push({ ...base, hora: hIn  });
      marcaciones.push({ ...base, hora: hOut });
    }
  }

  const COLS = ['identificador_biometrico','apellidos','nombres','fecha','hora',
                'serie_dispositivo','temperatura','foto'];
  const wbHoras = XLSX.utils.book_new();
  const wsHoras = XLSX.utils.json_to_sheet(marcaciones, { header: COLS });
  XLSX.utils.book_append_sheet(wbHoras, wsHoras, 'Marcaciones');
  return wbHoras;
}

function getHorario(tipo, diaSemana) {
  if (tipo === 'san_gaban') {
    if (diaSemana === 6) return { hIn: '08:00', hOut: '12:00' };
    return { hIn: '08:00', hOut: '17:00' };
  }
  return { hIn: '07:00', hOut: '19:00' };
}

// ── Descarga ──────────────────────────────────────────────────

function descargar(wb, filename, btnId) {
  const buffer = XLSX.write(wb, { bookType: 'xlsx', type: 'array' });
  const blob   = new Blob([buffer], { type: 'application/octet-stream' });
  const url    = URL.createObjectURL(blob);
  const btn    = document.getElementById(btnId);
  btn.href     = url;
  btn.download = filename;
}

// ── Utilidades ────────────────────────────────────────────────

function dniParaMarcacion(dni) {
  if (dni.length === 8 && dni.startsWith('0')) return dni.slice(1);
  return dni;
}

/** Normaliza un nombre: sin tildes, mayúsculas, sin espacios extra ni comas */
function normalizarNombre(str) {
  return str
    .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toUpperCase()
    .replace(/[,]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/** Distancia de Levenshtein entre dos strings */
function levenshtein(a, b) {
  const m = a.length, n = b.length;
  const dp = Array.from({ length: m + 1 }, (_, i) => [i]);
  for (let j = 0; j <= n; j++) dp[0][j] = j;
  for (let i = 1; i <= m; i++) {
    for (let j = 1; j <= n; j++) {
      dp[i][j] = a[i-1] === b[j-1]
        ? dp[i-1][j-1]
        : 1 + Math.min(dp[i-1][j], dp[i][j-1], dp[i-1][j-1]);
    }
  }
  return dp[m][n];
}

/**
 * Compara dos nombres ignorando orden de palabras, tildes, mayúsculas y comas.
 * Divide en palabras y verifica que cada palabra de A tenga una coincidencia
 * aproximada (Levenshtein) en B. Si el 80%+ de palabras coinciden → true.
 */
function similitudNombres(a, b) {
  const palabras = str => normalizarNombre(str).split(' ').filter(p => p.length > 1);
  const pa = palabras(a);
  const pb = palabras(b);
  if (pa.length === 0 || pb.length === 0) return 1;

  let coincidencias = 0;
  for (const pa_i of pa) {
    // Busca la palabra más similar en pb
    const mejorSim = Math.max(...pb.map(pb_j => {
      const maxLen = Math.max(pa_i.length, pb_j.length);
      return maxLen === 0 ? 1 : 1 - levenshtein(pa_i, pb_j) / maxLen;
    }));
    if (mejorSim >= 0.80) coincidencias++;
  }
  return coincidencias / pa.length;
}

/** Umbral mínimo de similitud para no generar advertencia */
const UMBRAL_SIMILITUD = 0.80;

function limpiarDni(val) {
  return String(val == null ? '' : val).replace(/\.0$/, '').trim();
}

/** DNI peruano: exactamente 8 dígitos */
function esDniPeruano(dni) {
  return /^\d{8}$/.test(dni);
}

function pad(n) {
  return String(n).padStart(2, '0');
}

// ── Log ───────────────────────────────────────────────────────

function log(msg, tipo = 'info') {
  const box  = document.getElementById('log-box');
  const line = document.createElement('div');
  line.className = 'log-' + tipo;
  line.textContent = msg;
  box.appendChild(line);
  box.scrollTop = box.scrollHeight;
}