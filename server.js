const express = require('express');
const mysql = require('mysql2/promise');
const bcrypt = require('bcryptjs');
const QRCode = require('qrcode');
const path = require('path');

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.urlencoded({ limit: '25mb', extended: true }));
app.use(express.static(path.join(__dirname, 'public')));



const dbConfig = {
    host: process.env.DB_HOST || 'localhost',
    port: process.env.DB_PORT || 3306,
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'agencia_viajes_db',
    ssl: process.env.DB_SSL === 'true' ? { rejectUnauthorized: false } : undefined
};

let pool;

async function initDB() {
    pool = mysql.createPool({ ...dbConfig, waitForConnections: true, connectionLimit: 10 });
    const conn = await pool.getConnection();
    try {
        await conn.query(`CREATE TABLE IF NOT EXISTS users (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nombre VARCHAR(120) NOT NULL,
            email VARCHAR(150) UNIQUE NOT NULL,
            telefono VARCHAR(30) DEFAULT '',
            preferencia VARCHAR(50) DEFAULT 'Playa',
            rol ENUM('cliente', 'admin') DEFAULT 'cliente',
            password VARCHAR(255) NOT NULL,
            creado_en TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);

        await conn.query(`CREATE TABLE IF NOT EXISTS destinations (
            id INT AUTO_INCREMENT PRIMARY KEY,
            nombre VARCHAR(120) NOT NULL,
            pais VARCHAR(80) NOT NULL,
            tipo ENUM('Nacional', 'Internacional') NOT NULL,
            categoria VARCHAR(50) NOT NULL,
            clima VARCHAR(80) NOT NULL,
            mejor_epoca VARCHAR(80) NOT NULL,
            requisitos VARCHAR(255) NOT NULL,
            descripcion TEXT NOT NULL,
            costo_base DECIMAL(10,2) NOT NULL,
            duracion_dias INT NOT NULL,
            cupo_disponible INT DEFAULT 20,
            imagen_url TEXT NOT NULL,
            pano_360_url TEXT NOT NULL,
            lat DECIMAL(10,6) NOT NULL,
            lng DECIMAL(10,6) NOT NULL,
            puntos_interes TEXT NOT NULL
        )`);

        await conn.query(`CREATE TABLE IF NOT EXISTS packages (
            id INT AUTO_INCREMENT PRIMARY KEY,
            destination_id INT NOT NULL,
            titulo VARCHAR(150) NOT NULL,
            transporte VARCHAR(120) NOT NULL,
            hospedaje VARCHAR(120) NOT NULL,
            alimentacion VARCHAR(120) NOT NULL,
            actividades TEXT NOT NULL,
            precio_total DECIMAL(10,2) NOT NULL,
            cupos INT DEFAULT 15,
            FOREIGN KEY (destination_id) REFERENCES destinations(id) ON DELETE CASCADE
        )`);

        await conn.query(`CREATE TABLE IF NOT EXISTS promotions (
            id INT AUTO_INCREMENT PRIMARY KEY,
            codigo VARCHAR(40) UNIQUE NOT NULL,
            descripcion VARCHAR(180) NOT NULL,
            descuento_porcentaje INT NOT NULL,
            activo TINYINT(1) DEFAULT 1
        )`);

        await conn.query(`CREATE TABLE IF NOT EXISTS bookings (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            package_id INT NOT NULL,
            fecha_salida VARCHAR(20) NOT NULL,
            viajeros INT NOT NULL,
            metodo_pago VARCHAR(50) NOT NULL,
            cupon_usado VARCHAR(40) DEFAULT NULL,
            total_pagado DECIMAL(10,2) NOT NULL,
            codigo_reserva VARCHAR(30) UNIQUE NOT NULL,
            estado_vuelo VARCHAR(80) DEFAULT 'A tiempo • Puerta B4',
            itinerario_json TEXT NOT NULL,
            fecha_compra TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (package_id) REFERENCES packages(id)
        )`);

        await conn.query(`CREATE TABLE IF NOT EXISTS reviews (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            destination_id INT NOT NULL,
            calificacion INT NOT NULL,
            comentario TEXT NOT NULL,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id),
            FOREIGN KEY (destination_id) REFERENCES destinations(id)
        )`);

        await conn.query(`CREATE TABLE IF NOT EXISTS notifications (
            id INT AUTO_INCREMENT PRIMARY KEY,
            user_id INT NOT NULL,
            titulo VARCHAR(120) NOT NULL,
            mensaje TEXT NOT NULL,
            leida TINYINT(1) DEFAULT 0,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            FOREIGN KEY (user_id) REFERENCES users(id)
        )`);
        // Tabla de Solicitudes de Autorización y Bitácora de Auditoría
        await conn.query(`CREATE TABLE IF NOT EXISTS approval_requests (
            id INT AUTO_INCREMENT PRIMARY KEY,
            accion_tipo VARCHAR(60) NOT NULL,
            descripcion TEXT NOT NULL,
            payload_json TEXT NOT NULL,
            solicitado_por_id INT NOT NULL,
            solicitado_por_nombre VARCHAR(120) NOT NULL,
            estado ENUM('PENDIENTE', 'APROBADO', 'RECHAZADO') DEFAULT 'PENDIENTE',
            autorizado_por_id INT DEFAULT NULL,
            autorizado_por_nombre VARCHAR(120) DEFAULT NULL,
            fecha_solicitud TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
            fecha_resolucion TIMESTAMP NULL DEFAULT NULL
        )`);

        // Tabla de Gastos Operativos para el Módulo Financiero
        await conn.query(`CREATE TABLE IF NOT EXISTS expenses (
            id INT AUTO_INCREMENT PRIMARY KEY,
            concepto VARCHAR(150) NOT NULL,
            categoria VARCHAR(60) NOT NULL,
            monto DECIMAL(10,2) NOT NULL,
            registrado_por VARCHAR(120) NOT NULL,
            fecha TIMESTAMP DEFAULT CURRENT_TIMESTAMP
        )`);

        // Sembrar gastos iniciales de ejemplo si está vacía
        const [expCount] = await conn.query("SELECT COUNT(*) AS count FROM expenses");
        if (expCount[0].count === 0) {
            await conn.query("INSERT INTO expenses (concepto, categoria, monto, registrado_por) VALUES ?", [[
                ["Campaña Publicitaria Redes Sociales", "Marketing", 4500.00, "Administrador Agencia"],
                ["Licencias GDS y Servidores Cloud", "Tecnología", 3200.00, "Administrador Agencia"],
                ["Comisiones Operativas de Agencia", "Operación", 2800.00, "Administrador Agencia"]
            ]]);
        }

        const [admins] = await conn.query("SELECT id FROM users WHERE email = 'admin@agencia.com'");
        if (admins.length === 0) {
            const hash = await bcrypt.hash('admin123', 10);
            await conn.query(
                "INSERT INTO users (nombre, email, telefono, preferencia, rol, password) VALUES (?, ?, ?, ?, ?, ?)",
                ['Administrador Agencia', 'admin@agencia.com', '8681002000', 'Cultural', 'admin', hash]
            );
        }

        const [destCount] = await conn.query("SELECT COUNT(*) AS count FROM destinations");
        if (destCount[0].count === 0) {
            const destinos = [
                [
                    "Cancún y Riviera Maya", "México", "Nacional", "Playa", "Tropical cálido 29°C", "Noviembre - Abril",
                    "INE o Pasaporte vigente",
                    "Playas de arena blanca, cenotes cristalinos, zona arqueológica de Chichén Itzá y vida nocturna frente al Caribe mexicano.",
                    8500.00, 4, 25,
                    "https://unsplash.com",
                    "https://pannellum.org",
                    21.161908, -86.851528,
                    "Hotel Zone Resort, Zona Arqueológica El Rey, Parque Xcaret, Isla Mujeres, Restaurante La Habichuela"
                ],
                [
                    "Oaxaca y Bahías de Huatulco", "México", "Nacional", "Cultural", "Templado 25°C", "Octubre - Marzo",
                    "Identificación oficial vigente",
                    "Capital gastronómica de México, Monte Albán, Hierve el Agua, talleres de alebrijes y bahías vírgenes del Pacífico.",
                    6800.00, 4, 18,
                    "https://unsplash.com",
                    "https://pannellum.org",
                    17.073184, -96.726589,
                    "Zócalo de Oaxaca, Zona Arqueológica Monte Albán, Hierve el Agua, Mercado 20 de Noviembre"
                ],
                [
                    "París y Valle del Loira", "Francia", "Internacional", "Romántico", "Templado oceánico 18°C", "Abril - Octubre",
                    "Pasaporte vigente (mín. 6 meses) y autorización ETIAS",
                    "La Ciudad de la Luz: Torre Eiffel, Museo del Louvre, crucero por el río Sena, Montmartre y castillos históricos.",
                    28500.00, 6, 12,
                    "https://unsplash.com",
                    "https://pannellum.org",
                    48.858370, 2.294481,
                    "Torre Eiffel, Museo del Louvre, Catedral de Notre Dame, Arco del Triunfo, Cafés de Montmartre"
                ],
                [
                    "Tokio y Monte Fuji", "Japón", "Internacional", "Aventura", "Templado 20°C", "Marzo - Mayo (Sakura)",
                    "Pasaporte vigente; mexicanos exentos de visa hasta 90 días",
                    "Fusión perfecta entre templos milenarios en Asakusa, tecnología en Akihabara, cruce de Shibuya y vistas del Monte Fuji.",
                    34900.00, 7, 10,
                    "https://unsplash.com",
                    "https://pannellum.org",
                    35.676192, 139.650311,
                    "Templo Senso-ji, Cruce de Shibuya, Torre de Tokio, Mercado Tsukiji, Excursión Monte Fuji"
                ]
            ];
            await conn.query(
                `INSERT INTO destinations (nombre, pais, tipo, categoria, clima, mejor_epoca, requisitos, descripcion, costo_base, duracion_dias, cupo_disponible, imagen_url, pano_360_url, lat, lng, puntos_interes) VALUES ?`,
                [destinos]
            );

            const paquetes = [
                [1, "Cancún Todo Incluido VIP", "Vuelo Redondo Clase Turista + Traslado Aeropuerto", "Hotel Grand Oasis 5★ Frente al Mar", "Todo Incluido (Buffet y Especialidades)", "Tour Chichén Itzá, Cenote Sagrado y Catamarán Isla Mujeres", 11200.00, 20],
                [2, "Oaxaca Mágico y Gastronómico", "Vuelo Redondo + Van Turística Climatizada", "Hotel Boutique Centro Histórico 4★", "Desayunos Oaxaqueños + Comida Tradicional", "Monte Albán, Hierve el Agua, Ruta del Mezcal y Degustación", 8400.00, 15],
                [3, "París Esencial Europeo", "Vuelo Internacional Redondo + Tren RER", "Hotel Le Marais 4★ París Centro", "Desayuno Continental Diario + Cena Crucero Sena", "Acceso Torre Eiffel, Museo del Louvre y Tour Versalles", 32900.00, 10],
                [4, "Japón Imperial y Tecnológico", "Vuelo Internacional + Japan Rail Pass 7 días", "Hotel Shinjuku Granbell 4★", "Desayunos + Cena Tradicional Izakaya", "Templos de Kioto, Monte Fuji, Shibuya y Akihabara", 39500.00, 8]
            ];
            await conn.query(
                `INSERT INTO packages (destination_id, titulo, transporte, hospedaje, alimentacion, actividades, precio_total, cupos) VALUES ?`,
                [paquetes]
            );

            const promos = [
                ["VERANO15", "15% de descuento en paquetes nacionales e internacionales", 15, 1],
                ["PRIMERAVIAJE10", "10% de bienvenida en tu primera reservación", 10, 1],
                ["VIP20", "20% exclusivo temporada baja", 20, 1]
            ];
            await conn.query("INSERT INTO promotions (codigo, descripcion, descuento_porcentaje, activo) VALUES ?", [promos]);
        }
        await conn.query("UPDATE destinations SET imagen_url = '/api/photo/cancun' WHERE nombre LIKE '%Canc%'");
        await conn.query("UPDATE destinations SET imagen_url = '/api/photo/oaxaca' WHERE nombre LIKE '%Oaxaca%'");
        await conn.query("UPDATE destinations SET imagen_url = '/api/photo/paris' WHERE nombre LIKE '%Par%'");
        await conn.query("UPDATE destinations SET imagen_url = '/api/photo/tokio' WHERE nombre LIKE '%Tokio%'");

        // Columnas para estado de pago, comprobante SPEI y fecha de cierre del viaje
             const alters = [
         "ALTER TABLE users MODIFY COLUMN rol ENUM('cliente', 'empleado', 'admin') DEFAULT 'cliente'",
         "ALTER TABLE destinations MODIFY COLUMN imagen_url LONGTEXT NOT NULL",
         "ALTER TABLE bookings ADD COLUMN estado_pago ENUM('PAGADO', 'PENDIENTE_PAGO', 'RECHAZADO') DEFAULT 'PAGADO'",
         "ALTER TABLE bookings ADD COLUMN comprobante_url LONGTEXT DEFAULT NULL",
         "ALTER TABLE bookings ADD COLUMN fecha_regreso VARCHAR(20) DEFAULT NULL",
         "ALTER TABLE destinations ADD COLUMN fecha_inicio VARCHAR(20) DEFAULT NULL",
         "ALTER TABLE destinations ADD COLUMN fecha_cierre VARCHAR(20) DEFAULT NULL"
     ];
     for (const sql of alters) {
         try { await conn.query(sql); } catch (e) {}
     }

        await conn.query("UPDATE destinations SET fecha_inicio = '2026-12-15', fecha_cierre = '2026-12-19' WHERE fecha_inicio IS NULL OR fecha_inicio = ''");


        console.log("Base de datos agencia_viajes_db inicializada correctamente.");
    } finally {
        conn.release();
    }
}
async function crearNotificacion(userId, titulo, mensaje) {
    await pool.query("INSERT INTO notifications (user_id, titulo, mensaje) VALUES (?, ?, ?)", [userId, titulo, mensaje]);
}

function generarItinerarioAutomatico(destino, paquete, dias, estilo) {
    const plan = [];
    const puntos = destino.puntos_interes.split(',').map(p => p.trim());
    for (let d = 1; d <= dias; d++) {
        if (d === 1) {
            plan.push({ dia: d, actividad: `Llegada a ${destino.nombre}, traslado (${paquete.transporte}) y check-in en ${paquete.hospedaje}. Tarde libre de exploración.` });
        } else if (d === dias) {
            plan.push({ dia: d, actividad: `Desayuno incluido, compras de recuerdos, check-out y traslado de regreso.` });
        } else {
            const punto = puntos[(d - 2) % puntos.length] || destino.nombre;
            plan.push({ dia: d, actividad: `Ruta temática (${estilo}): Visita guiada a ${punto}. Incluye ${paquete.alimentacion}.` });
        }
    }
    return plan;
}

app.post('/api/register', async (req, res) => {
    const { nombre, email, telefono, preferencia, password } = req.body;
    if (!nombre || !email || !password) return res.status(400).json({ error: "Campos obligatorios incompletos" });
    try {
        const hash = await bcrypt.hash(password, 10);
        const [result] = await pool.query(
            "INSERT INTO users (nombre, email, telefono, preferencia, password) VALUES (?, ?, ?, ?, ?)",
            [nombre, email, telefono || '', preferencia || 'Playa', hash]
        );
        await crearNotificacion(result.insertId, "¡Bienvenido a VoyageIA!", "Tu cuenta ha sido creada. Usa el cupón PRIMERAVIAJE10 en tu primera aventura.");
        res.json({ id: result.insertId, nombre, email, telefono: telefono || '', preferencia: preferencia || 'Playa', rol: 'cliente' });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') return res.status(400).json({ error: "Este correo ya está registrado" });
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/login', async (req, res) => {
    const { email, password } = req.body;
    try {
        const [rows] = await pool.query("SELECT * FROM users WHERE email = ?", [email]);
        const user = rows[0];
        if (!user) return res.status(400).json({ error: "Usuario no encontrado" });
        const ok = await bcrypt.compare(password, user.password);
        if (!ok) return res.status(401).json({ error: "Contraseña incorrecta" });
        res.json({ id: user.id, nombre: user.nombre, email: user.email, telefono: user.telefono, preferencia: user.preferencia, rol: user.rol });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.put('/api/users/:id', async (req, res) => {
    const { nombre, telefono, preferencia } = req.body;
    try {
        await pool.query("UPDATE users SET nombre = ?, telefono = ?, preferencia = ? WHERE id = ?", [nombre, telefono, preferencia, req.params.id]);
        await crearNotificacion(req.params.id, "Perfil actualizado", "Tus datos personales y preferencias de viaje se han guardado.");
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});
app.get('/api/admin/users', async (req, res) => {
    try {
        const [rows] = await pool.query("SELECT id, nombre, email, telefono, preferencia, rol, creado_en FROM users ORDER BY id DESC");
        res.json(rows);
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/admin/users', async (req, res) => {
    const { nombre, email, telefono, rol, password } = req.body;
    if (!nombre || !email || !password) {
        return res.status(400).json({ error: "Completa los campos obligatorios" });
    }
    try {
        const hash = await bcrypt.hash(password, 10);
        await pool.query(
            "INSERT INTO users (nombre, email, telefono, preferencia, rol, password) VALUES (?, ?, ?, ?, ?, ?)",
            [nombre, email, telefono || '', 'Playa', rol || 'empleado', hash]
        );
        res.json({ success: true });
    } catch (err) {
        if (err.code === 'ER_DUP_ENTRY') {
            return res.status(400).json({ error: "Ese correo ya está registrado" });
        }
        res.status(500).json({ error: err.message });
    }
});


app.get('/api/destinations', async (req, res) => {
    const { tipo, categoria, search } = req.query;
    let query = `
        SELECT d.*, COALESCE(ROUND(AVG(r.calificacion), 1), 4.8) AS rating, COUNT(r.id) AS total_reviews
        FROM destinations d
        LEFT JOIN reviews r ON d.id = r.destination_id
        WHERE 1=1
    `;
    const params = [];
    if (tipo) { query += " AND d.tipo = ?"; params.push(tipo); }
    if (categoria) { query += " AND d.categoria = ?"; params.push(categoria); }
    if (search) { query += " AND (d.nombre LIKE ? OR d.pais LIKE ?)"; params.push(`%${search}%`, `%${search}%`); }
    query += " GROUP BY d.id ORDER BY d.id ASC";

    const [destinos] = await pool.query(query, params);
    const [paquetes] = await pool.query("SELECT * FROM packages");
    const [reviews] = await pool.query(`
        SELECT r.*, u.nombre AS usuario_nombre
        FROM reviews r JOIN users u ON r.user_id = u.id ORDER BY r.fecha DESC
    `);

    const data = destinos.map(d => ({
        ...d,
        costo_base: Number(d.costo_base),
        lat: Number(d.lat),
        lng: Number(d.lng),
        paquetes: paquetes.filter(p => p.destination_id === d.id).map(p => ({ ...p, precio_total: Number(p.precio_total) })),
        reviews: reviews.filter(rev => rev.destination_id === d.id)
    }));
    res.json(data);
});

app.post('/api/admin/destinations', async (req, res) => {
    const { nombre, pais, tipo, categoria, clima, mejor_epoca, requisitos, descripcion, costo_base, duracion_dias, imagen_url, pano_360_url, lat, lng, puntos_interes, titulo_paquete, transporte, hospedaje, alimentacion, actividades, precio_total, cupos } = req.body;
    try {
        const [destRes] = await pool.query(
            `INSERT INTO destinations (nombre, pais, tipo, categoria, clima, mejor_epoca, requisitos, descripcion, costo_base, duracion_dias, cupo_disponible, imagen_url, pano_360_url, lat, lng, puntos_interes)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [nombre, pais, tipo, categoria, clima, mejor_epoca || 'Todo el año', requisitos || 'Identificación vigente', descripcion, costo_base, duracion_dias, cupos || 20, imagen_url, pano_360_url || 'https://pannellum.org', lat || 19.4326, lng || -99.1332, puntos_interes || nombre]
        );
        await pool.query(
            `INSERT INTO packages (destination_id, titulo, transporte, hospedaje, alimentacion, actividades, precio_total, cupos)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [destRes.insertId, titulo_paquete, transporte, hospedaje, alimentacion, actividades, precio_total, cupos || 20]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(500).json({ error: err.message });
    }
});

app.post('/api/reviews', async (req, res) => {
    const { user_id, destination_id, calificacion, comentario } = req.body;
    if (!user_id || !destination_id || !comentario) return res.status(400).json({ error: "Completa tu comentario" });
    await pool.query("INSERT INTO reviews (user_id, destination_id, calificacion, comentario) VALUES (?, ?, ?, ?)", [user_id, destination_id, calificacion || 5, comentario]);
    res.json({ success: true });
});

app.get('/api/promotions', async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM promotions WHERE activo = 1");
    res.json(rows);
});

app.post('/api/promotions/validate', async (req, res) => {
    const { codigo } = req.body;
    const [rows] = await pool.query("SELECT * FROM promotions WHERE codigo = ? AND activo = 1", [codigo.toUpperCase()]);
    if (rows.length === 0) return res.status(404).json({ error: "Cupón inválido o expirado" });
    res.json(rows[0]);
});

app.post('/api/admin/promotions', async (req, res) => {
    const { codigo, descripcion, descuento_porcentaje } = req.body;
    try {
        await pool.query("INSERT INTO promotions (codigo, descripcion, descuento_porcentaje) VALUES (?, ?, ?)", [codigo.toUpperCase(), descripcion, descuento_porcentaje]);
        res.json({ success: true });
    } catch (err) {
        res.status(400).json({ error: "El código de cupón ya existe" });
    }   
});
// Helper para sumar días a una fecha YYYY-MM-DD
function sumarDiasFecha(fechaStr, dias) {
    const [y, m, d] = fechaStr.split('-').map(Number);
    const dt = new Date(y, m - 1, d + Number(dias));
    return `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

app.post('/api/bookings', async (req, res) => {
    const { user_id, package_id, fecha_salida, viajeros, metodo_pago, cupon_codigo, estilo_itinerario, comprobante_base64 } = req.body;
    const conn = await pool.getConnection();
    try {
        await conn.beginTransaction();
        const [pkgRows] = await conn.query(
            `SELECT p.*, d.nombre AS destino_nombre, d.duracion_dias, d.puntos_interes
             FROM packages p JOIN destinations d ON p.destination_id = d.id WHERE p.id = ? FOR UPDATE`,
            [package_id]
        );
        const pkg = pkgRows[0];
        if (!pkg) throw new Error("Paquete no encontrado");
        if (pkg.cupos < viajeros) throw new Error(`Solo quedan ${pkg.cupos} lugares disponibles.`);

        const esTransferencia = metodo_pago.includes('Transferencia');
        if (esTransferencia && !comprobante_base64) {
            throw new Error("Debes subir el comprobante de transferencia para continuar.");
        }

        let descuento = 0;
        if (cupon_codigo) {
            const [promoRows] = await conn.query("SELECT * FROM promotions WHERE codigo = ? AND activo = 1", [cupon_codigo.toUpperCase()]);
            if (promoRows.length > 0) descuento = promoRows[0].descuento_porcentaje;
        }

        const subtotal = Number(pkg.precio_total) * Number(viajeros);
        const total_pagado = subtotal - (subtotal * (descuento / 100));
        const codigo_reserva = 'VYG-' + Math.random().toString(36).substring(2, 8).toUpperCase();
        const fecha_regreso = sumarDiasFecha(fecha_salida, pkg.duracion_dias);
        const estado_pago = esTransferencia ? 'PENDIENTE_PAGO' : 'PAGADO';

        const itinerario = generarItinerarioAutomatico(
            { nombre: pkg.destino_nombre, puntos_interes: pkg.puntos_interes },
            pkg,
            pkg.duracion_dias,
            estilo_itinerario || 'Turístico Completo'
        );

        await conn.query(
            `INSERT INTO bookings (user_id, package_id, fecha_salida, fecha_regreso, viajeros, metodo_pago, estado_pago, comprobante_url, cupon_usado, total_pagado, codigo_reserva, itinerario_json)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [user_id, package_id, fecha_salida, fecha_regreso, viajeros, metodo_pago, estado_pago, comprobante_base64 || null, cupon_codigo || null, total_pagado, codigo_reserva, JSON.stringify(itinerario)]
        );

        await conn.query("UPDATE packages SET cupos = cupos - ? WHERE id = ?", [viajeros, package_id]);
        await conn.commit();

        if (esTransferencia) {
            await crearNotificacion(user_id, `Comprobante en Revisión (${codigo_reserva})`, `Recibimos tu comprobante SPEI por $${total_pagado.toFixed(2)} MXN. Un administrador validará el depósito.`);
        } else {
            await crearNotificacion(user_id, `Pago Confirmado (${codigo_reserva})`, `Tu compra para ${pkg.destino_nombre} (${fecha_salida} al ${fecha_regreso}) fue aprobada.`);
        }

        res.json({ success: true, codigo_reserva, total_pagado, estado_pago, fecha_regreso });
    } catch (err) {
        await conn.rollback();
        res.status(400).json({ error: err.message });
    } finally {
        conn.release();
    }
});

// Admin: Confirmar o Rechazar comprobante de transferencia SPEI
app.post('/api/admin/bookings/:id/verify-payment', async (req, res) => {
    const { decision, admin_nombre } = req.body; // 'PAGADO' o 'RECHAZADO'
    const [rows] = await pool.query("SELECT * FROM bookings WHERE id = ?", [req.params.id]);
    const bk = rows[0];
    if (!bk) return res.status(404).json({ error: "Reserva no encontrada" });

    await pool.query("UPDATE bookings SET estado_pago = ? WHERE id = ?", [decision, req.params.id]);
    if (decision === 'RECHAZADO') {
        await pool.query("UPDATE packages SET cupos = cupos + ? WHERE id = ?", [bk.viajeros, bk.package_id]);
        await crearNotificacion(bk.user_id, `Transferencia Rechazada (${bk.codigo_reserva})`, `El administrador ${admin_nombre} rechazó el comprobante de pago.`);
    } else {
        await crearNotificacion(bk.user_id, `Transferencia Aprobada (${bk.codigo_reserva})`, `¡Tu pago fue confirmado por ${admin_nombre}! Tu itinerario ya está activo.`);
    }
    res.json({ success: true });
});


app.get('/api/users/:id/bookings', async (req, res) => {
    const [rows] = await pool.query(`
        SELECT b.*, p.titulo AS paquete_titulo, p.transporte, p.hospedaje, p.alimentacion,
               d.id AS destination_id, d.nombre AS destino_nombre, d.pais, d.lat, d.lng, d.puntos_interes
        FROM bookings b
        JOIN packages p ON b.package_id = p.id
        JOIN destinations d ON p.destination_id = d.id
        WHERE b.user_id = ?
        ORDER BY b.fecha_compra DESC
    `, [req.params.id]);
    res.json(rows);
});

app.get('/api/users/:id/notifications', async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM notifications WHERE user_id = ? ORDER BY fecha DESC LIMIT 15", [req.params.id]);
    res.json(rows);
});

app.post('/api/ai/chat', async (req, res) => {
    const msg = (req.body.mensaje || '').toLowerCase();
    const [destinos] = await pool.query("SELECT * FROM destinations");

    let respuesta = "Puedo ayudarte con información sobre requisitos migratorios, clima, precios, recomendaciones de destinos o cómo usar el simulador de presupuesto. ¿Qué destino te interesa?";

    const destinoMencionado = destinos.find(d => msg.includes(d.nombre.toLowerCase().split(' ')[0]) || msg.includes(d.pais.toLowerCase()));

    if (destinoMencionado) {
        if (msg.includes('visa') || msg.includes('requisito') || msg.includes('pasaporte')) {
            respuesta = `📋 Requisitos para ${destinoMencionado.nombre} (${destinoMencionado.pais}): ${destinoMencionado.requisitos}.`;
        } else if (msg.includes('clima') || msg.includes('epoca') || msg.includes('cuando')) {
            respuesta = `🌤️ Clima en ${destinoMencionado.nombre}: ${destinoMencionado.clima}. La mejor época para viajar es ${destinoMencionado.mejor_epoca}.`;
        } else {
            respuesta = `✈️ ${destinoMencionado.nombre} (${destinoMencionado.tipo}): ${destinoMencionado.descripcion} Costo base desde $${Number(destinoMencionado.costo_base).toFixed(2)} MXN por ${destinoMencionado.duracion_dias} días.`;
        }
    } else if (msg.includes('visa') || msg.includes('pasaporte') || msg.includes('requisito')) {
        respuesta = "🛂 Para viajes Nacionales en México solo necesitas identificación oficial vigente (INE/Pasaporte). Para Francia necesitas pasaporte vigente y autorización ETIAS; para Japón pasaporte vigente (sin visa hasta 90 días para mexicanos).";
    } else if (msg.includes('playa') || msg.includes('calor')) {
        respuesta = "🏖️ Te recomiendo Cancún y Riviera Maya (29°C todo el año) o Bahías de Huatulco. Puedes ver sus recorridos 360° en la pestaña Destinos.";
    } else if (msg.includes('barato') || msg.includes('economico') || msg.includes('descuento') || msg.includes('cupon')) {
        respuesta = "🎟️ Nuestros destinos más accesibles son Oaxaca ($6,800) y Cancún ($8,500). Además puedes aplicar el cupón VERANO15 para un 15% de descuento.";
    }

    res.json({ respuesta });
});

app.post('/api/ai/recommend', async (req, res) => {
    const { presupuesto, categoria, viajeros, user_id } = req.body;
    const [destinos] = await pool.query("SELECT * FROM destinations");

    let visitadosIds = [];
    if (user_id) {
        const [prev] = await pool.query(`
            SELECT DISTINCT p.destination_id FROM bookings b JOIN packages p ON b.package_id = p.id WHERE b.user_id = ?
        `, [user_id]);
        visitadosIds = prev.map(r => r.destination_id);
    }

    const recomendados = destinos.map(d => {
        let score = 50;
        const costoGrupo = Number(d.costo_base) * Number(viajeros || 1);
        if (costoGrupo <= Number(presupuesto)) score += 30;
        if (d.categoria.toLowerCase() === (categoria || '').toLowerCase()) score += 25;
        if (!visitadosIds.includes(d.id)) score += 10;

        return {
            ...d,
            costo_grupo: costoGrupo,
            afinidad: Math.min(score, 99),
            motivo: !visitadosIds.includes(d.id) ? "Nuevo destino acorde a tu perfil" : "Favorito recurrente"
        };
    }).sort((a, b) => b.afinidad - a.afinidad);

    res.json(recomendados);
});

app.get('/api/admin/reports', async (req, res) => {
    const [[totales]] = await pool.query("SELECT COUNT(*) AS total_reservas, COALESCE(SUM(total_pagado), 0) AS ingresos_totales FROM bookings");
    const [topDestinos] = await pool.query(`
        SELECT d.nombre, COUNT(b.id) AS ventas, COALESCE(SUM(b.total_pagado), 0) AS ingresos
        FROM bookings b
        JOIN packages p ON b.package_id = p.id
        JOIN destinations d ON p.destination_id = d.id
        GROUP BY d.id ORDER BY ventas DESC
    `);
    const [topClientes] = await pool.query(`
        SELECT u.nombre, u.email, COUNT(b.id) AS viajes, COALESCE(SUM(b.total_pagado), 0) AS gasto_total
        FROM bookings b JOIN users u ON b.user_id = u.id
        GROUP BY u.id ORDER BY viajes DESC LIMIT 5
    `);
    res.json({ totales, topDestinos, topClientes });
});

app.get('/api/qr', async (req, res) => {
    const text = req.query.text || 'VOYAGE-IA';
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, width: 140 });
    res.type('image/svg+xml').send(svg);
});
app.get('/api/qr', async (req, res) => {
    const text = req.query.text || 'VOYAGE-IA';
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, width: 140 });
    res.type('image/svg+xml').send(svg);
});

// Generador local de fotografías panorámicas SVG (Funciona 100% offline)
app.get('/api/photo/:tema', (req, res) => {
    const temas = {
        cancun: { c1: '#0284c7', c2: '#38bdf8', suelo: '#fde047', titulo: 'CANCUN Y RIVIERA MAYA', sub: 'Caribe Mexicano - Playas y Arqueologia' },
        oaxaca: { c1: '#b45309', c2: '#f59e0b', suelo: '#15803d', titulo: 'OAXACA Y HUATULCO', sub: 'Cultura, Gastronomia y Bahias' },
        paris: { c1: '#1e3a8a', c2: '#6366f1', suelo: '#334155', titulo: 'PARIS, FRANCIA', sub: 'Torre Eiffel y Valle del Loira' },
        tokio: { c1: '#be123c', c2: '#fb7185', suelo: '#1e293b', titulo: 'TOKIO Y MONTE FUJI', sub: 'Tradicion y Tecnologia en Japon' }
    };
    const t = temas[req.params.tema] || temas.cancun;
    const svg = `<svg xmlns="http://w3.org" width="800" height="400" viewBox="0 0 800 400">
        <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0%" stop-color="${t.c1}"/><stop offset="100%" stop-color="${t.c2}"/></linearGradient></defs>
        <rect width="800" height="400" fill="url(#g)"/>
        <circle cx="650" cy="95" r="45" fill="rgba(255,255,255,0.25)"/>
        <path d="M0 310 Q 250 250 500 300 T 800 280 L 800 400 L 0 400 Z" fill="${t.suelo}" opacity="0.85"/>
        <text x="40" y="185" fill="white" font-family="Arial, sans-serif" font-size="34" font-weight="bold">${t.titulo}</text>
        <text x="42" y="220" fill="white" font-family="Arial, sans-serif" font-size="18">${t.sub}</text>
    </svg>`;
    res.setHeader('Content-Type', 'image/svg+xml');
    res.send(svg);
});
// Helper para ejecutar la acción aprobada en la base de datos
async function ejecutarAccionAprobada(tipo, payload) {
    if (tipo === 'CREAR_DESTINO') {
        const cupoGrupo = Number(payload.cupos) || 20;
        const [destRes] = await pool.query(
            `INSERT INTO destinations (nombre, pais, tipo, categoria, clima, mejor_epoca, requisitos, descripcion, costo_base, duracion_dias, cupo_disponible, imagen_url, pano_360_url, lat, lng, puntos_interes, fecha_inicio, fecha_cierre)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
            [payload.nombre, payload.pais, payload.tipo, payload.categoria, payload.clima, 'Todo el año', 'Identificación vigente', payload.descripcion, payload.costo_base, payload.duracion_dias, cupoGrupo, payload.imagen_url || '/api/photo/cancun', 'https://pannellum.org', 19.4326, -99.1332, payload.nombre, payload.fecha_inicio, payload.fecha_cierre]
        );
        await pool.query(
            `INSERT INTO packages (destination_id, titulo, transporte, hospedaje, alimentacion, actividades, precio_total, cupos)
             VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
            [destRes.insertId, payload.titulo_paquete, payload.transporte, payload.hospedaje, payload.alimentacion, payload.actividades, payload.precio_total, cupoGrupo]
        );
    

    } else if (tipo === 'CREAR_CUPON') {
        await pool.query("INSERT INTO promotions (codigo, descripcion, descuento_porcentaje) VALUES (?, ?, ?)", [payload.codigo.toUpperCase(), payload.descripcion, payload.descuento_porcentaje]);
    } else if (tipo === 'CREAR_USUARIO') {
        const hash = await bcrypt.hash(payload.password, 10);
        await pool.query(
            "INSERT INTO users (nombre, email, telefono, preferencia, rol, password) VALUES (?, ?, ?, ?, ?, ?)",
            [payload.nombre, payload.email, payload.telefono || '', 'Playa', payload.rol || 'cliente', hash]
        );
    } else if (tipo === 'EDITAR_CLIENTE') {
        await pool.query(
            "UPDATE users SET nombre = ?, email = ?, telefono = ?, preferencia = ? WHERE id = ?",
            [payload.nombre, payload.email, payload.telefono, payload.preferencia, payload.target_user_id]
        );
        await crearNotificacion(payload.target_user_id, "Datos actualizados por Agencia", "Un administrador autorizó la actualización de tus datos personales.");
    }


// Enviar solicitud (Si es Admin se ejecuta y queda auto-aprobada; si es Empleado queda PENDIENTE)
app.post('/api/requests', async (req, res) => {
    const { accion_tipo, descripcion, payload, actor_id, actor_nombre, actor_rol } = req.body;
    try {
        if (actor_rol === 'admin') {
            await ejecutarAccionAprobada(accion_tipo, payload);
            await pool.query(
                `INSERT INTO approval_requests (accion_tipo, descripcion, payload_json, solicitado_por_id, solicitado_por_nombre, estado, autorizado_por_id, autorizado_por_nombre, fecha_resolucion)
                 VALUES (?, ?, ?, ?, ?, 'APROBADO', ?, ?, NOW())`,
                [accion_tipo, descripcion, JSON.stringify(payload), actor_id, actor_nombre, actor_id, actor_nombre]
            );
            return res.json({ status: 'APROBADO', message: 'Acción ejecutada y registrada en bitácora.' });
        } else {
            await pool.query(
                `INSERT INTO approval_requests (accion_tipo, descripcion, payload_json, solicitado_por_id, solicitado_por_nombre, estado)
                 VALUES (?, ?, ?, ?, ?, 'PENDIENTE')`,
                [accion_tipo, descripcion, JSON.stringify(payload), actor_id, actor_nombre]
            );
            return res.json({ status: 'PENDIENTE', message: 'Solicitud enviada. Queda pendiente de autorización por un Administrador.' });
        }
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Listar todas las solicitudes y bitácora de auditoría
app.get('/api/admin/requests', async (req, res) => {
    const [rows] = await pool.query("SELECT * FROM approval_requests ORDER BY id DESC");
    res.json(rows);
});

// Aprobar o Rechazar solicitud pendiente (Solo Admin)
app.post('/api/admin/requests/:id/resolve', async (req, res) => {
    const { decision, admin_id, admin_nombre } = req.body; // 'APROBADO' o 'RECHAZADO'
    try {
        const [rows] = await pool.query("SELECT * FROM approval_requests WHERE id = ?", [req.params.id]);
        const item = rows[0];
        if (!item) return res.status(404).json({ error: "Solicitud no encontrada" });
        if (item.estado !== 'PENDIENTE') return res.status(400).json({ error: "Esta solicitud ya fue resuelta" });

        if (decision === 'APROBADO') {
            await ejecutarAccionAprobada(item.accion_tipo, JSON.parse(item.payload_json));
        }

        await pool.query(
            "UPDATE approval_requests SET estado = ?, autorizado_por_id = ?, autorizado_por_nombre = ?, fecha_resolucion = NOW() WHERE id = ?",
            [decision, admin_id, admin_nombre, req.params.id]
        );
        res.json({ success: true });
    } catch (err) {
        res.status(400).json({ error: err.message });
    }
});

// Monitoreo global de viajes en curso y pendientes (Admin y Empleado)
app.get('/api/admin/bookings', async (req, res) => {
    const [rows] = await pool.query(`
        SELECT b.*, u.nombre AS cliente_nombre, u.email AS cliente_email, u.telefono AS cliente_tel,
               p.titulo AS paquete_titulo, p.transporte, p.hospedaje,
               d.nombre AS destino_nombre, d.pais, d.duracion_dias
        FROM bookings b
        JOIN users u ON b.user_id = u.id
        JOIN packages p ON b.package_id = p.id
        JOIN destinations d ON p.destination_id = d.id
        ORDER BY b.fecha_salida ASC
    `);
    res.json(rows);
});

// Módulo Financiero Ejecutivo (Solo Admin)
app.get('/api/admin/finance', async (req, res) => {
    const [bookings] = await pool.query(`
        SELECT b.*, p.titulo AS paquete_titulo, p.cupos AS cupos_restantes,
               d.nombre AS destino_nombre, d.cupo_disponible AS cupo_inicial, d.fecha_inicio, d.fecha_cierre
        FROM bookings b
        JOIN packages p ON b.package_id = p.id
        JOIN destinations d ON p.destination_id = d.id
        WHERE b.estado_pago != 'RECHAZADO'
    `);
    const [expenses] = await pool.query("SELECT * FROM expenses ORDER BY fecha DESC");
    const [paquetesActivos] = await pool.query(`
        SELECT p.id, p.titulo, p.precio_total, p.cupos AS cupos_disponibles,
               d.nombre AS destino_nombre, d.cupo_disponible AS cupo_total, d.fecha_inicio, d.fecha_cierre,
               COALESCE(SUM(CASE WHEN b.estado_pago != 'RECHAZADO' THEN b.viajeros ELSE 0 END), 0) AS vendidos,
               COALESCE(SUM(CASE WHEN b.estado_pago != 'RECHAZADO' THEN b.total_pagado ELSE 0 END), 0) AS ingresos_viaje
        FROM packages p
        JOIN destinations d ON p.destination_id = d.id
        LEFT JOIN bookings b ON b.package_id = p.id
        GROUP BY p.id
    `);

    const ingresosBrutos = bookings.reduce((acc, b) => acc + Number(b.total_pagado), 0);
    const costoProveedores = ingresosBrutos * 0.62;
    const gastosOperativos = expenses.reduce((acc, e) => acc + Number(e.monto), 0);
    const egresosTotales = costoProveedores + gastosOperativos;
    const utilidadNeta = ingresosBrutos - egresosTotales;
    const margenPorcentaje = ingresosBrutos > 0 ? ((utilidadNeta / ingresosBrutos) * 100).toFixed(1) : 0;

    const porDestino = {};
    bookings.forEach(b => {
        porDestino[b.destino_nombre] = (porDestino[b.destino_nombre] || 0) + Number(b.total_pagado);
    });

    const viajesDetalle = paquetesActivos.map(v => {
        const ing = Number(v.ingresos_viaje);
        const gananciaNetaViaje = ing * 0.38; // Margen directo después de costo proveedor (62%)
        return {
            ...v,
            ingresos_viaje: ing,
            ganancia_neta: gananciaNetaViaje
        };
    });

    res.json({
        kpis: {
            ingresosBrutos,
            costoProveedores,
            gastosOperativos,
            egresosTotales,
            utilidadNeta,
            margenPorcentaje,
            totalViajes: bookings.length,
            ticketPromedio: bookings.length > 0 ? ingresosBrutos / bookings.length : 0
        },
        porDestino,
        viajesDetalle,
        expenses
    });
});


// Registrar gasto operativo (Solo Admin)
app.post('/api/admin/expenses', async (req, res) => {
    const { concepto, categoria, monto, registrado_por } = req.body;
    await pool.query("INSERT INTO expenses (concepto, categoria, monto, registrado_por) VALUES (?, ?, ?, ?)", [concepto, categoria, monto, registrado_por]);
    res.json({ success: true });
});
}

    const PORT = process.env.PORT || 4000;
    initDB().then(() => {
        app.listen(PORT, '0.0.0.0', () => console.log(`Agencia de Viajes corriendo en http://localhost:${PORT}`));
    }).catch(err => console.error("Error MySQL:", err.message));
