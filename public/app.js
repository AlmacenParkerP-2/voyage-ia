let currentUser = JSON.parse(localStorage.getItem('voyage_user')) || null;
let allDestinations = [];
let activePromo = null;

function getTodayStr() {
    const h = new Date();
    return `${h.getFullYear()}-${String(h.getMonth() + 1).padStart(2, '0')}-${String(h.getDate()).padStart(2, '0')}`;
}

updateAuthUI();
loadDestinations();
loadPromos();

function switchTab(tab) {
    ['catalogo', 'ia', 'comparador', 'viajes', 'cuenta', 'admin', 'encurso', 'autorizaciones', 'finanzas'].forEach(t => {
        document.getElementById(`tab-${t}`)?.classList.add('hidden');
        document.getElementById(`dnav-${t}`)?.classList.remove('active');
        document.getElementById(`mnav-${t}`)?.classList.remove('active');
    });
    document.getElementById(`tab-${tab}`)?.classList.remove('hidden');
    document.getElementById(`dnav-${tab}`)?.classList.add('active');
    document.getElementById(`mnav-${tab}`)?.classList.add('active');

    if (tab === 'viajes') loadBookings();
    if (tab === 'cuenta' && currentUser) loadNotifications();
    if (tab === 'admin') loadAdminDashboard();
    if (tab === 'encurso') loadLiveTrips();
    if (tab === 'autorizaciones') loadApprovals();
    if (tab === 'finanzas') loadFinanceDashboard();
}

function toggleAuth(mode) {
    document.getElementById('login-form').classList.toggle('hidden', mode !== 'login');
    document.getElementById('register-form').classList.toggle('hidden', mode !== 'register');
}

document.getElementById('register-form').addEventListener('submit', async e => {
    e.preventDefault();
    const res = await fetch('/api/register', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            nombre: document.getElementById('r-nombre').value,
            email: document.getElementById('r-email').value,
            telefono: document.getElementById('r-tel').value,
            preferencia: document.getElementById('r-pref').value,
            password: document.getElementById('r-pass').value
        })
    });
    const data = await res.json();
    if (res.ok) {
        currentUser = data;
        localStorage.setItem('voyage_user', JSON.stringify(data));
        document.getElementById('register-form').reset();
        updateAuthUI();
        switchTab('catalogo');
    } else alert(data.error);
});

document.getElementById('login-form').addEventListener('submit', async e => {
    e.preventDefault();
    const res = await fetch('/api/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: document.getElementById('l-email').value, password: document.getElementById('l-pass').value })
    });
    const data = await res.json();
    if (res.ok) {
        currentUser = data;
        localStorage.setItem('voyage_user', JSON.stringify(data));
        document.getElementById('login-form').reset();
        updateAuthUI();
        switchTab((data.rol === 'admin' || data.rol === 'empleado') ? 'admin' : 'catalogo');
    } else alert(data.error);
});

function logout() {
    currentUser = null;
    localStorage.removeItem('voyage_user');
    document.getElementById('login-form').reset();
    document.getElementById('register-form').reset();
    updateAuthUI();
}

function updateAuthUI() {
    const esAdmin = currentUser?.rol === 'admin';
    const esStaff = currentUser?.rol === 'admin' || currentUser?.rol === 'empleado';

    // Pestañas de Operaciones y Viajes en Curso (Admin y Empleado)
    document.getElementById('dnav-admin')?.classList.toggle('hidden', !esStaff);
    document.getElementById('mnav-admin')?.classList.toggle('hidden', !esStaff);
    document.getElementById('dnav-encurso')?.classList.toggle('hidden', !esStaff);

    // Pestañas exclusivas del Administrador (Autorizaciones y Finanzas)
    document.getElementById('dnav-autorizaciones')?.classList.toggle('hidden', !esAdmin);
    document.getElementById('dnav-finanzas')?.classList.toggle('hidden', !esAdmin);

    if (currentUser) {
        document.getElementById('user-pill').innerText = `${currentUser.nombre.split(' ')[0]} (${currentUser.rol.toUpperCase()})`;
        document.getElementById('auth-box').classList.add('hidden');
        document.getElementById('profile-box').classList.remove('hidden');
        document.getElementById('p-nombre').value = currentUser.nombre;
        document.getElementById('p-tel').value = currentUser.telefono || '';
        document.getElementById('p-pref').value = currentUser.preferencia || 'Playa';
    } else {
        document.getElementById('user-pill').innerText = 'Iniciar Sesión';
        document.getElementById('auth-box').classList.remove('hidden');
        document.getElementById('profile-box').classList.add('hidden');
    }
}

async function updateProfile() {
    const nombre = document.getElementById('p-nombre').value;
    const telefono = document.getElementById('p-tel').value;
    const preferencia = document.getElementById('p-pref').value;
    await fetch(`/api/users/${currentUser.id}`, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ nombre, telefono, preferencia })
    });
    currentUser = { ...currentUser, nombre, telefono, preferencia };
    localStorage.setItem('voyage_user', JSON.stringify(currentUser));
    updateAuthUI();
    loadNotifications();
    alert("Perfil actualizado correctamente.");
}

async function loadNotifications() {
    const res = await fetch(`/api/users/${currentUser.id}/notifications`);
    const notifs = await res.json();
    document.getElementById('notifications-list').innerHTML = notifs.map(n => `
        <div style="background:#f8fafc; border-left:4px solid var(--accent); padding:10px; border-radius:8px; font-size:12px;">
            <strong>${n.titulo}</strong>
            <p style="color:#475569; margin-top:3px;">${n.mensaje}</p>
        </div>
    `).join('') || '<p style="font-size:12px; color:#94a3b8;">Sin notificaciones.</p>';
}
async function loadPromos() {
    const res = await fetch('/api/promotions');
    const promos = await res.json();
    document.getElementById('promos-banner').innerHTML = '🏷️ <strong>Cupones activos:</strong> ' + promos.map(p => `<span style="background:white; color:var(--primary); padding:2px 7px; border-radius:5px; font-weight:800; margin-left:5px;">${p.codigo} (-${p.descuento_porcentaje}%)</span>`).join(' ');
}

async function loadDestinations() {
    const params = new URLSearchParams({
        search: document.getElementById('f-search').value,
        tipo: document.getElementById('f-tipo').value,
        categoria: document.getElementById('f-cat').value
    });
    const res = await fetch(`/api/destinations?${params}`);
    allDestinations = await res.json();

    const options = allDestinations.map(d => `<option value="${d.id}">${d.nombre} (${d.pais}) - $${d.costo_base}</option>`).join('');
    document.getElementById('sim-destino').innerHTML = options;
    document.getElementById('comp-1').innerHTML = options;
    document.getElementById('comp-2').innerHTML = options;
    if (allDestinations.length > 1) document.getElementById('comp-2').selectedIndex = 1;
    calcSimulator();
    renderComparator();

    document.getElementById('destinations-grid').innerHTML = allDestinations.map(d => {
        const pkg = d.paquetes[0];
        return `
        <div class="card">
            <img src="${d.imagen_url}" class="card-img" alt="${d.nombre}" onerror="this.onerror=null; this.src='/api/photo/cancun';">
            <div class="card-body">
                <div>
                    <div class="badges">
                        <span class="badge">${d.tipo}</span>
                        <span class="badge">${d.categoria}</span>
                        <span class="badge badge-rating">⭐ ${d.rating} (${d.total_reviews})</span>
                    </div>
                    <h3 style="font-size:18px; color:var(--dark);">${d.nombre}, ${d.pais}</h3>
                    <p style="font-size:12px; color:#64748b; margin:6px 0;">${d.descripcion}</p>
                    <p style="font-size:12px;"><strong>🌤️ Clima:</strong> ${d.clima} • <strong>⏱️ ${d.duracion_dias} días</strong></p>
                    <p style="font-size:12px; color:var(--primary); font-weight:700; margin-top:4px;">📅 Salida: ${d.fecha_inicio || 'Por definir'} | Regreso: ${d.fecha_cierre || 'Por definir'}</p>

                    ${pkg ? `<div style="background:#f8fafc; padding:10px; border-radius:10px; margin-top:8px; font-size:12px; border:1px solid #e2e8f0;">
                        <strong>📦 ${pkg.titulo}</strong><br>
                        ✈️ ${pkg.transporte} | 🏨 ${pkg.hospedaje}<br>
                        🍽️ ${pkg.alimentacion}<br>
                                                ${pkg.cupos > 0
                    ? `<span style="color:var(--success); font-weight:700;">Cupos disponibles: ${pkg.cupos} / ${d.cupo_disponible}</span>`
                    : `<span style="color:var(--danger); font-weight:800;">🚫 CUPO LLENO / AGOTADO</span>`}
                    </div>` : ''}
                </div>
                <div>
                    <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px;">
                        <span style="font-size:19px; font-weight:800; color:var(--primary);">$${(pkg ? pkg.precio_total : d.costo_base).toLocaleString()} MXN</span>
                        <button class="btn btn-outline" style="padding:6px 10px; font-size:11px;" onclick="openReviews(${d.id})">💬 Reseñas</button>
                    </div>
                    <div class="btn-group">
                                        ${(currentUser && (currentUser.rol === 'admin' || currentUser.rol === 'empleado'))
                ? `<button class="btn btn-outline" style="width:100%; margin-top:6px; font-size:12px;" onclick="openEditDestModal(${d.id})">📷 Cambiar Foto / Fechas</button>`
                : ''}

                        <button class="btn btn-outline" onclick="open360(${d.id})">🌐 Tour 360°</button>
                        <button class="btn btn-outline" onclick="openMap(${d.id})">🗺️ Mapa Ruta</button>
                    </div>
                    ${pkg ? (pkg.cupos > 0
                ? `<button class="btn btn-primary" style="width:100%; margin-top:8px;" onclick="openBookingModal(${d.id})">Reservar Paquete</button>`
                : `<button class="btn" disabled style="width:100%; margin-top:8px; background:#94a3b8; color:white; cursor:not-allowed;">🚫 Agotado</button>`
            ) : ''}

                </div>
            </div>
        </div>`;
    }).join('');
}
function openEditDestModal(destId) {
    const d = allDestinations.find(x => x.id === destId);
    document.getElementById('umodal-title').innerText = `📷 Actualizar Foto y Fechas: ${d.nombre}`;
    document.getElementById('umodal-body').innerHTML = `
        <div style="display:grid; gap:10px; font-size:13px;">
            <label><strong>Seleccionar Nueva Fotografía desde tu PC</strong></label>
            <input type="file" id="ed-img-file" accept="image/*">
            <label><strong>Fecha de Salida Programada</strong></label>
            <input type="date" id="ed-fecha-ini" value="${d.fecha_inicio || ''}" onchange="calcEditDestCloseDate(${d.duracion_dias})">
            <label><strong>Fecha de Regreso (${d.duracion_dias} días)</strong></label>
            <input type="date" id="ed-fecha-fin" value="${d.fecha_cierre || ''}" readonly style="background:#e2e8f0; font-weight:700;">
            <button type="button" class="btn btn-primary" onclick="saveDestUpdates(${d.id}, ${d.duracion_dias})">Guardar Cambios</button>
        </div>
    `;
    document.getElementById('universal-modal').classList.remove('hidden');
}

function calcEditDestCloseDate(dias) {
    const ini = document.getElementById('ed-fecha-ini').value;
    if (!ini) return;
    const [y, m, d] = ini.split('-').map(Number);
    const dt = new Date(y, m - 1, d + Number(dias));
    document.getElementById('ed-fecha-fin').value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

async function saveDestUpdates(destId, dias) {
    calcEditDestCloseDate(dias);
    const fileInput = document.getElementById('ed-img-file');
    let imagen_url = null;
    if (fileInput && fileInput.files && fileInput.files[0]) {
        imagen_url = await fileToBase64(fileInput.files[0]);
    }
    const fecha_inicio = document.getElementById('ed-fecha-ini').value;
    const fecha_cierre = document.getElementById('ed-fecha-fin').value;

    const res = await fetch(`/api/admin/destinations/${destId}/photo`, {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ imagen_url, fecha_inicio, fecha_cierre })
    });
    if (res.ok) {
        alert("✅ Destino actualizado correctamente.");
        closeModal();
        loadDestinations();
    }
}

function open360(destId) {
    const d = allDestinations.find(x => x.id === destId);
    document.getElementById('umodal-title').innerText = `🌐 Recorrido Virtual Panorámico 360° - ${d.nombre}`;
    document.getElementById('umodal-body').innerHTML = `
        <p style="font-size:12px; color:#64748b; margin-bottom:10px;">
            🖱️ Arrastra la imagen horizontalmente con el mouse/dedo o usa la barra inferior para girar la vista en 360°.
        </p>
        <div id="pano-box" style="width:100%; height:320px; overflow:hidden; border-radius:14px; position:relative; border:2px solid #cbd5e1; cursor:grab; user-select:none;">
            <img id="pano-img" src="${d.imagen_url}" draggable="false" style="width:240%; height:100%; object-fit:cover; transform:translateX(-29%); transition:transform 0.05s linear;">
            <div style="position:absolute; bottom:10px; right:10px; background:rgba(15,23,42,0.75); color:white; padding:4px 10px; border-radius:20px; font-size:11px; font-weight:700;">
                🧭 Vista 360° • <span id="pano-deg">180°</span>
            </div>
        </div>
        <input type="range" id="pano-slider" min="0" max="58" value="29" style="width:100%; margin-top:12px;"
            oninput="updatePanoView(this.value)">
    `;
    document.getElementById('universal-modal').classList.remove('hidden');

    // Permitir arrastrar con mouse o pantalla táctil
    const box = document.getElementById('pano-box');
    const slider = document.getElementById('pano-slider');
    let isDragging = false, startX = 0, startVal = 29;

    box.onmousedown = e => { isDragging = true; startX = e.clientX; startVal = Number(slider.value); box.style.cursor = 'grabbing'; };
    window.onmouseup = () => { isDragging = false; if (box) box.style.cursor = 'grab'; };
    window.onmousemove = e => {
        if (!isDragging) return;
        const delta = (startX - e.clientX) * 0.12;
        const next = Math.max(0, Math.min(58, startVal + delta));
        slider.value = next;
        updatePanoView(next);
    };
}

function updatePanoView(val) {
    const img = document.getElementById('pano-img');
    const deg = document.getElementById('pano-deg');
    if (img) img.style.transform = `translateX(-${val}%)`;
    if (deg) deg.innerText = `${Math.round((val / 58) * 360)}°`;
}


function openMap(destId) {
    const d = allDestinations.find(x => x.id === destId);
    document.getElementById('umodal-title').innerText = `🗺️ Mapa Interactivo y Puntos de Interés - ${d.nombre}`;
    document.getElementById('umodal-body').innerHTML = `
        <div id="map-viewer"></div>
        <div style="margin-top:12px; font-size:13px;"><strong>📍 Lugares incluidos en la ruta:</strong> ${d.puntos_interes}</div>
    `;
    document.getElementById('universal-modal').classList.remove('hidden');
    setTimeout(() => {
        if (window.L) {
            const map = L.map('map-viewer').setView([d.lat, d.lng], 12);
            L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png').addTo(map);
            L.marker([d.lat, d.lng]).addTo(map).bindPopup(`<b>${d.nombre}</b><br>${d.puntos_interes}`).openPopup();
        }
    }, 150);
}

function openReviews(destId) {
    const d = allDestinations.find(x => x.id === destId);
    document.getElementById('umodal-title').innerText = `⭐ Valoraciones de ${d.nombre}`;
    document.getElementById('umodal-body').innerHTML = `
        <div style="max-height:200px; overflow-y:auto; display:grid; gap:8px; margin-bottom:14px;">
            ${d.reviews.map(r => `<div style="background:#f8fafc; padding:10px; border-radius:10px; font-size:13px;">
                <strong>${r.usuario_nombre}</strong> • ${'⭐'.repeat(r.calificacion)}<br><span style="color:#475569;">${r.comentario}</span>
            </div>`).join('') || '<p style="font-size:13px; color:#94a3b8;">Sé el primero en calificar este destino.</p>'}
        </div>
        <div style="display:grid; gap:8px; border-top:1px solid #e2e8f0; padding-top:12px;">
            <select id="rev-stars"><option value="5">⭐⭐⭐⭐⭐ (5 - Excelente)</option><option value="4">⭐⭐⭐⭐ (4 - Muy bueno)</option><option value="3">⭐⭐⭐ (3 - Regular)</option></select>
            <textarea id="rev-text" placeholder="Escribe tu experiencia sobre el destino, hotel y actividades..."></textarea>
            <button class="btn btn-primary" onclick="submitReview(${d.id})">Publicar Valoración</button>
        </div>
    `;
    document.getElementById('universal-modal').classList.remove('hidden');
}

async function submitReview(destId) {
    if (!currentUser) return alert("Inicia sesión para publicar una valoración.");
    const calificacion = document.getElementById('rev-stars').value;
    const comentario = document.getElementById('rev-text').value.trim();
    if (!comentario) return alert("Escribe un comentario.");
    await fetch('/api/reviews', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ user_id: currentUser.id, destination_id: destId, calificacion, comentario })
    });
    closeModal();
    loadDestinations();
}
function calcAdminCloseDate() {
    const ini = document.getElementById('ad-fecha-inicio')?.value;
    const dias = Number(document.getElementById('ad-dias')?.value || 4);
    if (!ini) return;
    const [y, m, d] = ini.split('-').map(Number);
    const dt = new Date(y, m - 1, d + dias);
    document.getElementById('ad-fecha-cierre').value = `${dt.getFullYear()}-${String(dt.getMonth() + 1).padStart(2, '0')}-${String(dt.getDate()).padStart(2, '0')}`;
}

function openBookingModal(destId) {
    if (!currentUser) { alert("Inicia sesión para reservar."); switchTab('cuenta'); return; }
    const d = allDestinations.find(x => x.id === destId);
    const pkg = d.paquetes[0];
    activePromo = null;

    const fechaSalidaAgencia = d.fecha_inicio || getTodayStr();
    const fechaRegresoAgencia = d.fecha_cierre || fechaSalidaAgencia;

    document.getElementById('umodal-title').innerText = `Reservar: ${pkg.titulo} (${d.duracion_dias} días)`;
    document.getElementById('umodal-body').innerHTML = `
        <div style="display:grid; gap:10px; font-size:13px;">
            <div style="background:#f1f5f9; padding:10px 12px; border-radius:10px; border:1px solid #cbd5e1; display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                <div>
                    <span style="font-size:11px; color:#64748b; display:block;">📅 SALIDA PROGRAMADA</span>
                    <strong style="color:var(--primary); font-size:14px;">${fechaSalidaAgencia}</strong>
                    <input type="hidden" id="bk-fecha" value="${fechaSalidaAgencia}">
                </div>
                <div>
                    <span style="font-size:11px; color:#64748b; display:block;">🏁 REGRESO / CIERRE</span>
                    <strong style="color:var(--primary); font-size:14px;">${fechaRegresoAgencia}</strong>
                </div>
            </div>

            <label><strong>Número de Viajeros (Disponibles: ${pkg.cupos})</strong></label>
            <input type="number" id="bk-viajeros" value="1" min="1" max="${pkg.cupos}" oninput="updateBookingTotal(${pkg.precio_total})">
            <label><strong>Estilo de Itinerario Automático</strong></label>
            <select id="bk-estilo">
                <option value="Turístico Completo">Turístico Completo</option>
                <option value="Relajación y Gastronomía">Relajación y Gastronomía</option>
                <option value="Aventura Extrema">Aventura Extrema</option>
            </select>
            <label><strong>Cupón Promocional</strong></label>
            <div style="display:flex; gap:6px;">
                <input type="text" id="bk-cupon" placeholder="Ej. VERANO15">
                <button type="button" class="btn btn-outline" onclick="applyCoupon(${pkg.precio_total})">Aplicar</button>
            </div>
            <label><strong>Método de Pago Electrónico</strong></label>
            <select id="bk-pago" onchange="togglePaymentFields()">
                <option value="Tarjeta de Crédito">💳 Tarjeta de Crédito</option>
                <option value="Tarjeta de Débito">💳 Tarjeta de Débito</option>
                <option value="Transferencia Electrónica SPEI">🏦 Transferencia Electrónica SPEI</option>
            </select>

            <div id="card-fields" style="background:#f8fafc; padding:12px; border-radius:12px; border:1px solid #cbd5e1; display:grid; gap:8px;">
                <strong style="color:var(--primary);">💳 Datos de la Tarjeta</strong>
                <input type="text" id="card-name" placeholder="Nombre del titular como aparece en la tarjeta">
                <input type="text" id="card-num" placeholder="Número de tarjeta (16 dígitos)" maxlength="19">
                <div style="display:grid; grid-template-columns:1fr 1fr; gap:8px;">
                    <input type="text" id="card-exp" placeholder="MM/AA (ej. 08/29)" maxlength="5">
                    <input type="password" id="card-cvv" placeholder="CVV (3 dígitos)" maxlength="4">
                </div>
            </div>

            <div id="spei-fields" class="hidden" style="background:#fefce8; padding:12px; border-radius:12px; border:1px solid #fde047; display:grid; gap:8px;">
                <strong style="color:#854d0e;">🏦 Datos para Transferencia SPEI</strong>
                <div style="font-size:12px; color:#713f12; line-height:1.5;">
                    • <strong>Banco:</strong> BBVA México<br>
                    • <strong>Beneficiario:</strong> VoyageIA Agencia de Viajes S.A.<br>
                    • <strong>CLABE Interbancaria:</strong> <span style="font-family:monospace; font-weight:800;">0121 8000 1234 5678 90</span><br>
                    • <strong>Cuenta:</strong> 0123456789
                </div>
                <label style="font-size:12px; font-weight:700; color:#854d0e;">📎 Sube tu comprobante de pago (Imagen o PDF):</label>
                <input type="file" id="spei-file" accept="image/*,.pdf">
                <span style="font-size:11px; color:#854d0e;">* Tu reserva quedará en estado <strong>Pendiente de Confirmación</strong> hasta que un Administrador valide el depósito.</span>
            </div>

            <div style="background:#e0f2fe; padding:12px; border-radius:10px; text-align:center;">
                <span>Total a Pagar:</span>
                <div id="bk-total" style="font-size:22px; font-weight:800; color:var(--primary);">$${pkg.precio_total.toLocaleString()} MXN</div>
            </div>
            <button type="button" id="btn-confirm-pay" class="btn btn-primary" onclick="confirmBooking(${pkg.id})">Confirmar Pago y Generar Itinerario</button>
        </div>
    `;
    document.getElementById('universal-modal').classList.remove('hidden');
}


function togglePaymentFields() {
    const metodo = document.getElementById('bk-pago').value;
    const esSpei = metodo.includes('Transferencia');
    document.getElementById('card-fields').classList.toggle('hidden', esSpei);
    document.getElementById('spei-fields').classList.toggle('hidden', !esSpei);
}

function fileToBase64(file) {
    return new Promise((resolve, reject) => {
        if (!file.type.startsWith('image/')) {
            const reader = new FileReader();
            reader.onload = () => resolve(reader.result);
            reader.onerror = reject;
            return reader.readAsDataURL(file);
        }
        const reader = new FileReader();
        reader.onload = event => {
            const img = new Image();
            img.onload = () => {
                const canvas = document.createElement('canvas');
                const maxW = 700;
                const scale = Math.min(1, maxW / img.width);
                canvas.width = img.width * scale;
                canvas.height = img.height * scale;
                const ctx = canvas.getContext('2d');
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/jpeg', 0.65));
            };
            img.src = event.target.result;
        };
        reader.onerror = reject;
        reader.readAsDataURL(file);
    });
}



async function applyCoupon(basePrice) {
    const codigo = document.getElementById('bk-cupon').value.trim();
    if (!codigo) return;
    const res = await fetch('/api/promotions/validate', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ codigo })
    });
    const data = await res.json();
    if (res.ok) {
        activePromo = data;
        alert(`Cupón ${data.codigo} aplicado: ${data.descuento_porcentaje}% de descuento.`);
        updateBookingTotal(basePrice);
    } else alert(data.error);
}

function updateBookingTotal(basePrice) {
    const viajeros = Number(document.getElementById('bk-viajeros').value || 1);
    let total = basePrice * viajeros;
    if (activePromo) total -= total * (activePromo.descuento_porcentaje / 100);
    document.getElementById('bk-total').innerText = `$${total.toLocaleString()} MXN`;
}

async function confirmBooking(packageId) {
    const metodo = document.getElementById('bk-pago').value;
    const btn = document.getElementById('btn-confirm-pay');
    let comprobante_base64 = null;

    try {
        if (metodo.includes('Transferencia')) {
            const fileInput = document.getElementById('spei-file');
            if (!fileInput || !fileInput.files || fileInput.files.length === 0) {
                return alert("Por favor selecciona y sube la foto o PDF de tu comprobante de transferencia.");
            }
            btn.disabled = true;
            btn.innerText = "⏳ Subiendo comprobante...";
            comprobante_base64 = await fileToBase64(fileInput.files[0]);
        } else {
            const titular = document.getElementById('card-name').value.trim();
            const num = document.getElementById('card-num').value.replace(/\s+/g, '');
            const exp = document.getElementById('card-exp').value.trim();
            const cvv = document.getElementById('card-cvv').value.trim();
            if (!titular || num.length < 15 || !exp || cvv.length < 3) {
                return alert("Completa correctamente los datos de tu tarjeta (Titular, 16 dígitos, Vencimiento y CVV).");
            }
            btn.disabled = true;
            btn.innerText = "⏳ Procesando autorización bancaria...";
            await new Promise(r => setTimeout(r, 1200));
        }

        const res = await fetch('/api/bookings', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                user_id: currentUser.id,
                package_id: packageId,
                fecha_salida: document.getElementById('bk-fecha').value,
                viajeros: Number(document.getElementById('bk-viajeros').value),
                metodo_pago: metodo,
                cupon_codigo: activePromo ? activePromo.codigo : null,
                estilo_itinerario: document.getElementById('bk-estilo').value,
                comprobante_base64
            })
        });

        const text = await res.text();
        let data;
        try { data = JSON.parse(text); } catch { throw new Error("El archivo es demasiado pesado o hubo un error en el servidor."); }

        if (res.ok) {
            if (data.estado_pago === 'PENDIENTE_PAGO') {
                alert(`✅ Comprobante enviado (${data.codigo_reserva}). Tu viaje está PENDIENTE DE CONFIRMACIÓN por un Administrador.`);
            } else {
                alert(`✅ ¡Pago con tarjeta aprobado! Código: ${data.codigo_reserva} (Del ${document.getElementById('bk-fecha').value} al ${data.fecha_regreso})`);
            }
            closeModal();
            loadDestinations();
            switchTab('viajes');
        } else {
            alert(data.error || "No se pudo completar la reservación.");
        }
    } catch (err) {
        alert("Error: " + err.message);
    } finally {
        btn.disabled = false;
        btn.innerText = "Confirmar Pago y Generar Itinerario";
    }
}



function closeModal() { document.getElementById('universal-modal').classList.add('hidden'); }

async function loadBookings() {
    const list = document.getElementById('bookings-list');
    if (!currentUser) { list.innerHTML = '<p>Inicia sesión para ver tus viajes.</p>'; return; }
    const res = await fetch(`/api/users/${currentUser.id}/bookings`);
    const rows = await res.json();
    const hoy = getTodayStr();

    list.innerHTML = rows.map(b => {
        const vencido = b.fecha_salida < hoy;
        const itinerario = JSON.parse(b.itinerario_json || '[]');
        const qrText = `VoyageIA | Reserva: ${b.codigo_reserva} | Destino: ${b.destino_nombre} | Salida: ${b.fecha_salida} | Viajeros: ${b.viajeros}`;

        return `
        <div class="card" style="padding:18px; border-left:5px solid ${vencido ? '#94a3b8' : 'var(--success)'};">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:8px;">
                <span class="badge" style="background:${vencido ? '#fee2e2' : '#dcfce7'}; color:${vencido ? '#b91c1c' : '#15803d'};">
                    ${vencido ? 'VIAJE FINALIZADO' : 'ACTIVO • ' + b.estado_vuelo}
                </span>
                <strong style="font-family:monospace; background:var(--dark); color:white; padding:3px 8px; border-radius:6px;">${b.codigo_reserva}</strong>
            </div>
            <h3>${b.destino_nombre} (${b.pais})</h3>
            <p style="font-size:12px; color:#64748b; margin:4px 0;">📅 Salida: <strong>${b.fecha_salida}</strong> • 👥 ${b.viajeros} viajero(s) • 💳 ${b.metodo_pago}</p>
            <p style="font-size:13px; font-weight:700; color:var(--primary);">Total pagado: $${Number(b.total_pagado).toLocaleString()} MXN</p>

            <div style="background:#f8fafc; padding:10px; border-radius:10px; margin-top:10px; font-size:12px;">
                <strong>📋 Itinerario Digital Día por Día (RF-09):</strong>
                <ul style="margin-left:16px; margin-top:6px; display:grid; gap:4px;">
                    ${itinerario.map(i => `<li><strong>Día ${i.dia}:</strong> ${i.actividad}</li>`).join('')}
                </ul>
            </div>
            <div style="text-align:center; margin-top:12px; border-top:1px dashed #cbd5e1; padding-top:10px;">
                <img src="/api/qr?text=${encodeURIComponent(qrText)}" style="width:110px; height:110px;">
                <div style="font-size:11px; color:#64748b;">Pase Digital Verificado</div>
            </div>
        </div>`;
    }).join('') || '<p>No tienes reservaciones registradas aún.</p>';
}

async function runRecommender() {
    const res = await fetch('/api/ai/recommend', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            presupuesto: document.getElementById('rec-presupuesto').value,
            categoria: document.getElementById('rec-categoria').value,
            viajeros: document.getElementById('rec-viajeros').value,
            user_id: currentUser?.id
        })
    });
    const recs = await res.json();
    document.getElementById('rec-results').innerHTML = recs.slice(0, 3).map(r => `
        <div style="background:#f8fafc; padding:12px; border-radius:12px; border:1px solid #cbd5e1; font-size:13px;">
            <div style="display:flex; justify-content:space-between;">
                <strong>${r.nombre} (${r.pais})</strong>
                <span class="badge" style="background:#dcfce7; color:#15803d;">${r.afinidad}% Match</span>
            </div>
            <p style="font-size:12px; color:#64748b; margin:4px 0;">${r.motivo} • Costo grupo: $${r.costo_grupo.toLocaleString()} MXN</p>
        </div>
    `).join('');
}

function calcSimulator() {
    const destId = Number(document.getElementById('sim-destino').value);
    const dest = allDestinations.find(d => d.id === destId);
    if (!dest) return;
    const dias = Number(document.getElementById('sim-dias').value);
    const viajeros = Number(document.getElementById('sim-viajeros').value || 1);
    const multHotel = Number(document.getElementById('sim-hotel').value);
    const extraTrans = Number(document.getElementById('sim-transporte').value);

    document.getElementById('sim-dias-lbl').innerText = dias;
    const costoPorDia = (dest.costo_base / dest.duracion_dias) * dias;
    const total = ((costoPorDia * multHotel) + extraTrans) * viajeros;
    document.getElementById('sim-total').innerText = `$${Math.round(total).toLocaleString()} MXN`;
}

function renderComparator() {
    const d1 = allDestinations.find(d => d.id === Number(document.getElementById('comp-1').value));
    const d2 = allDestinations.find(d => d.id === Number(document.getElementById('comp-2').value));
    if (!d1 || !d2) return;

    document.getElementById('comp-table').innerHTML = `
        <table>
            <tr><th>Criterio</th><th>${d1.nombre}</th><th>${d2.nombre}</th></tr>
            <tr><td><strong>País / Tipo</strong></td><td>${d1.pais} (${d1.tipo})</td><td>${d2.pais} (${d2.tipo})</td></tr>
            <tr><td><strong>Costo Base</strong></td><td>$${d1.costo_base.toLocaleString()} MXN</td><td>$${d2.costo_base.toLocaleString()} MXN</td></tr>
            <tr><td><strong>Duración</strong></td><td>${d1.duracion_dias} días</td><td>${d2.duracion_dias} días</td></tr>
            <tr><td><strong>Clima</strong></td><td>${d1.clima}</td><td>${d2.clima}</td></tr>
            <tr><td><strong>Mejor Época</strong></td><td>${d1.mejor_epoca}</td><td>${d2.mejor_epoca}</td></tr>
            <tr><td><strong>Requisitos</strong></td><td>${d1.requisitos}</td><td>${d2.requisitos}</td></tr>
            <tr><td><strong>Atracciones</strong></td><td>${d1.puntos_interes}</td><td>${d2.puntos_interes}</td></tr>
        </table>
    `;
}

function toggleChat() { document.getElementById('chat-window').classList.toggle('hidden'); }

document.getElementById('chat-form').addEventListener('submit', async e => {
    e.preventDefault();
    const input = document.getElementById('chat-input');
    const msg = input.value.trim();
    if (!msg) return;

    const box = document.getElementById('chat-messages');
    box.innerHTML += `<div class="msg-user">${msg}</div>`;
    input.value = '';

    const res = await fetch('/api/ai/chat', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ mensaje: msg })
    });
    const data = await res.json();
    box.innerHTML += `<div class="msg-bot">${data.respuesta}</div>`;
    box.scrollTop = box.scrollHeight;
});

// ==================== OPERACIONES Y SOLICITUDES CON AUTORIZACIÓN ====================
let cachedUsers = [];

async function loadAdminDashboard() {
    const usrRes = await fetch('/api/admin/users');
    cachedUsers = await usrRes.json();

    const esAdmin = currentUser?.rol === 'admin';
    const notice = document.getElementById('role-notice');
    if (notice) {
        notice.innerText = esAdmin
            ? "Modo Administrador: Tus cambios se aplican directo y quedan auditados."
            : "Modo Empleado: Todos tus cambios se envían a autorización del Administrador.";
        notice.style.background = esAdmin ? "#dcfce7" : "#fef3c7";
        notice.style.color = esAdmin ? "#15803d" : "#b45309";
    }

    const rolSelect = document.getElementById('au-rol');
    if (rolSelect) {
        rolSelect.innerHTML = esAdmin
            ? `<option value="cliente">Rol: Cliente</option><option value="empleado">Rol: Empleado</option><option value="admin">Rol: Administrador</option>`
            : `<option value="cliente">Rol: Cliente</option>`;
    }

    document.getElementById('admin-users-table').innerHTML = `
        <table>
            <tr><th>Nombre</th><th>Correo</th><th>Rol</th><th>Acción</th></tr>
            ${cachedUsers.map(u => `
                <tr>
                    <td>${u.nombre}</td>
                    <td>${u.email}</td>
                    <td><strong>${u.rol.toUpperCase()}</strong></td>
                    <td>
                        ${u.rol === 'cliente' ? `<button class="btn btn-outline" style="padding:4px 8px; font-size:11px;" onclick="openEditClientModal(${u.id})">✏️ Editar</button>` : '-'}
                    </td>
                </tr>
            `).join('')}
        </table>
    `;
}

async function enviarSolicitudOperativa(accion_tipo, descripcion, payload) {
    const res = await fetch('/api/requests', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            accion_tipo,
            descripcion,
            payload,
            actor_id: currentUser.id,
            actor_nombre: currentUser.nombre,
            actor_rol: currentUser.rol
        })
    });
    const data = await res.json();
    if (res.ok) {
        alert(data.message);
        loadDestinations();
        loadPromos();
        loadAdminDashboard();
    } else {
        alert(data.error || "Error al procesar la solicitud");
    }
}

document.getElementById('admin-dest-form').addEventListener('submit', async e => {
    e.preventDefault();
    calcAdminCloseDate();

    const imgInput = document.getElementById('ad-img-file');
    let imagenBase64 = '/api/photo/cancun';
    if (imgInput && imgInput.files && imgInput.files[0]) {
        imagenBase64 = await fileToBase64(imgInput.files[0]);
    }

    const payload = {
        nombre: document.getElementById('ad-nombre').value,
        pais: document.getElementById('ad-pais').value,
        tipo: document.getElementById('ad-tipo').value,
        categoria: document.getElementById('ad-cat').value,
        clima: document.getElementById('ad-clima').value,
        descripcion: document.getElementById('ad-desc').value,
        costo_base: document.getElementById('ad-costo').value,
        duracion_dias: document.getElementById('ad-dias').value,
        cupos: document.getElementById('ad-cupos').value,
        fecha_inicio: document.getElementById('ad-fecha-inicio').value,
        fecha_cierre: document.getElementById('ad-fecha-cierre').value,
        imagen_url: imagenBase64,
        titulo_paquete: document.getElementById('ad-pkg').value,
        transporte: document.getElementById('ad-trans').value,
        hospedaje: document.getElementById('ad-hotel').value,
        alimentacion: document.getElementById('ad-alim').value,
        actividades: document.getElementById('ad-act').value,
        precio_total: document.getElementById('ad-precio').value
    };
    await enviarSolicitudOperativa('CREAR_DESTINO', `Nuevo destino "${payload.nombre}" y paquete "${payload.titulo_paquete}" ($${payload.precio_total})`, payload);
    e.target.reset();
});


document.getElementById('admin-promo-form').addEventListener('submit', async e => {
    e.preventDefault();
    const payload = {
        codigo: document.getElementById('ap-cod').value.toUpperCase(),
        descripcion: document.getElementById('ap-desc').value,
        descuento_porcentaje: document.getElementById('ap-pct').value
    };
    await enviarSolicitudOperativa('CREAR_CUPON', `Nuevo cupón "${payload.codigo}" con ${payload.descuento_porcentaje}% de descuento`, payload);
    e.target.reset();
});

document.getElementById('admin-user-form').addEventListener('submit', async e => {
    e.preventDefault();
    const payload = {
        nombre: document.getElementById('au-nombre').value,
        email: document.getElementById('au-email').value,
        telefono: document.getElementById('au-tel').value,
        rol: document.getElementById('au-rol').value,
        password: document.getElementById('au-pass').value
    };
    await enviarSolicitudOperativa('CREAR_USUARIO', `Alta de usuario "${payload.nombre}" (${payload.email}) con rol ${payload.rol.toUpperCase()}`, payload);
    e.target.reset();
});

function openEditClientModal(userId) {
    const u = cachedUsers.find(x => x.id === userId);
    if (!u) return;
    document.getElementById('umodal-title').innerText = `✏️ Editar Datos de Cliente: ${u.nombre}`;
    document.getElementById('umodal-body').innerHTML = `
        <div style="display:grid; gap:10px; font-size:13px;">
            <label><strong>Nombre Completo</strong></label>
            <input type="text" id="ec-nombre" value="${u.nombre}">
            <label><strong>Correo Electrónico</strong></label>
            <input type="email" id="ec-email" value="${u.email}">
            <label><strong>Teléfono</strong></label>
            <input type="text" id="ec-tel" value="${u.telefono || ''}">
            <label><strong>Preferencia Turística</strong></label>
            <select id="ec-pref">
                <option value="Playa" ${u.preferencia === 'Playa' ? 'selected' : ''}>Playa</option>
                <option value="Cultural" ${u.preferencia === 'Cultural' ? 'selected' : ''}>Cultural</option>
                <option value="Romántico" ${u.preferencia === 'Romántico' ? 'selected' : ''}>Romántico</option>
                <option value="Aventura" ${u.preferencia === 'Aventura' ? 'selected' : ''}>Aventura</option>
            </select>
            <button class="btn btn-primary" onclick="submitEditClient(${u.id}, '${u.nombre}')">
                ${currentUser.rol === 'admin' ? 'Guardar Cambios Ahora' : 'Enviar Edición a Autorización del Admin'}
            </button>
        </div>
    `;
    document.getElementById('universal-modal').classList.remove('hidden');
}

async function submitEditClient(targetId, oldName) {
    const payload = {
        target_user_id: targetId,
        nombre: document.getElementById('ec-nombre').value,
        email: document.getElementById('ec-email').value,
        telefono: document.getElementById('ec-tel').value,
        preferencia: document.getElementById('ec-pref').value
    };
    closeModal();
    await enviarSolicitudOperativa('EDITAR_CLIENTE', `Edición de cliente "${oldName}" → Nombre: ${payload.nombre}, Tel: ${payload.telefono}, Pref: ${payload.preferencia}`, payload);
}

// ==================== CENTRO DE AUTORIZACIONES Y BITÁCORA (SOLO ADMIN) ====================
async function loadApprovals() {
    const res = await fetch('/api/admin/requests');
    const all = await res.json();
    const pendientes = all.filter(r => r.estado === 'PENDIENTE');
    const bkRes = await fetch('/api/admin/bookings');
    const allBk = await bkRes.json();
    const speiPendientes = allBk.filter(b => b.estado_pago === 'PENDIENTE_PAGO');

    document.getElementById('pending-payments-list').innerHTML = speiPendientes.map(b => `
        <div class="card" style="padding:16px; border-left:5px solid #0284c7;">
            <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                <span class="badge">TRANSFERENCIA SPEI</span>
                <strong>${b.codigo_reserva}</strong>
            </div>
            <p style="font-size:13px;"><strong>Cliente:</strong> ${b.cliente_nombre} • <strong>Destino:</strong> ${b.destino_nombre}</p>
            <p style="font-size:14px; font-weight:800; color:var(--primary); margin:4px 0;">Monto: $${Number(b.total_pagado).toLocaleString()} MXN</p>
            ${b.comprobante_url ? `<a href="${b.comprobante_url}" download="comprobante_${b.codigo_reserva}" class="btn btn-outline" style="display:inline-block; text-align:center; margin:6px 0; font-size:12px;">📄 Ver / Descargar Comprobante</a>` : ''}
            <div class="btn-group">
                <button class="btn btn-primary" style="background:var(--success);" onclick="verifySpeiPayment(${b.id}, 'PAGADO')">✅ Confirmar Pago</button>
                <button class="btn btn-primary" style="background:var(--danger);" onclick="verifySpeiPayment(${b.id}, 'RECHAZADO')">❌ Rechazar</button>
            </div>
        </div>
    `).join('') || '<p style="font-size:13px; color:#64748b;">No hay comprobantes SPEI pendientes de revisión.</p>';

    document.getElementById('pending-requests-list').innerHTML = pendientes.map(p => `
        <div class="card" style="padding:16px; border-left:5px solid #f59e0b;">
            <div style="display:flex; justify-content:space-between; margin-bottom:6px;">
                <span class="badge" style="background:#fef3c7; color:#b45309;">${p.accion_tipo}</span>
                <span style="font-size:11px; color:#64748b;">${new Date(p.fecha_solicitud).toLocaleString()}</span>
            </div>
            <p style="font-size:13px; font-weight:600; margin-bottom:6px;">${p.descripcion}</p>
            <p style="font-size:12px; color:#475569; margin-bottom:12px;">👤 Solicitado por: <strong>${p.solicitado_por_nombre}</strong></p>
            <div class="btn-group">
                <button class="btn btn-primary" style="background:var(--success);" onclick="resolveRequest(${p.id}, 'APROBADO')">✅ Autorizar</button>
                <button class="btn btn-primary" style="background:var(--danger);" onclick="resolveRequest(${p.id}, 'RECHAZADO')">❌ Rechazar</button>
            </div>
        </div>
    `).join('') || '<p style="font-size:13px; color:#64748b;">No hay solicitudes pendientes por autorizar.</p>';

    document.getElementById('audit-log-table').innerHTML = `
        <table>
            <tr>
                <th>Fecha Solicitud</th>
                <th>Acción</th>
                <th>Detalle del Cambio</th>
                <th>Realizado por</th>
                <th>Estado</th>
                <th>Autorizado / Revisado por</th>
            </tr>
            ${all.map(r => `
                <tr>
                    <td>${new Date(r.fecha_solicitud).toLocaleString()}</td>
                    <td><strong>${r.accion_tipo}</strong></td>
                    <td>${r.descripcion}</td>
                    <td>${r.solicitado_por_nombre}</td>
                    <td>
                        <span class="badge" style="background:${r.estado === 'APROBADO' ? '#dcfce7' : r.estado === 'RECHAZADO' ? '#fee2e2' : '#fef3c7'}; color:${r.estado === 'APROBADO' ? '#15803d' : r.estado === 'RECHAZADO' ? '#b91c1c' : '#b45309'};">
                            ${r.estado}
                        </span>
                    </td>
                    <td>${r.autorizado_por_nombre ? `<strong>${r.autorizado_por_nombre}</strong><br><span style="font-size:11px; color:#64748b;">${new Date(r.fecha_resolucion).toLocaleString()}</span>` : 'En espera...'}</td>
                </tr>
            `).join('')}
        </table>
    `;
}

async function resolveRequest(id, decision) {
    const res = await fetch(`/api/admin/requests/${id}/resolve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            decision,
            admin_id: currentUser.id,
            admin_nombre: currentUser.nombre
        })
    });
    if (res.ok) {
        alert(`Solicitud marcada como ${decision}.`);
        loadApprovals();
        loadDestinations();
        loadPromos();
    } else {
        const d = await res.json();
        alert(d.error);
    }
}
async function verifySpeiPayment(bookingId, decision) {
    await fetch(`/api/admin/bookings/${bookingId}/verify-payment`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ decision, admin_nombre: currentUser.nombre })
    });
    alert(decision === 'PAGADO' ? "Pago SPEI confirmado." : "Pago SPEI rechazado y cupos liberados.");
    loadApprovals();
    loadDestinations();
}


// ==================== MONITOREO DE VIAJES EN CURSO Y PENDIENTES ====================
function getEstadoTemporal(fechaInicio, fechaFin) {
    const hoy = getTodayStr();
    const cierre = fechaFin || fechaInicio;
    if (hoy < fechaInicio) return { code: 'PROXIMOS', label: '🟡 PRÓXIMO', bg: '#fef3c7', color: '#b45309' };
    if (hoy >= fechaInicio && hoy <= cierre) return { code: 'ENCURSO', label: '🟢 EN CURSO', bg: '#dcfce7', color: '#15803d' };
    return { code: 'FINALIZADOS', label: '⚪ FINALIZADO', bg: '#f1f5f9', color: '#475569' };
}

async function loadLiveTrips() {
    const res = await fetch('/api/admin/bookings');
    const trips = await res.json();
    const filtro = document.getElementById('filtro-viajes-estado').value;

    const conEstado = trips.map(t => ({ ...t, temp: getEstadoTemporal(t.fecha_salida, t.fecha_regreso) }));
    const enCurso = conEstado.filter(t => t.temp.code === 'ENCURSO');
    const proximos = conEstado.filter(t => t.temp.code === 'PROXIMOS');
    const finalizados = conEstado.filter(t => t.temp.code === 'FINALIZADOS');

    document.getElementById('live-trips-kpis').innerHTML = `
        <div class="card" style="padding:14px; text-align:center;"><span style="font-size:11px; color:#64748b;">🟢 EN CURSO HOY</span><h2 style="color:var(--success);">${enCurso.length}</h2></div>
        <div class="card" style="padding:14px; text-align:center;"><span style="font-size:11px; color:#64748b;">🟡 PRÓXIMOS</span><h2 style="color:#b45309;">${proximos.length}</h2></div>
        <div class="card" style="padding:14px; text-align:center;"><span style="font-size:11px; color:#64748b;">⚪ FINALIZADOS</span><h2 style="color:#64748b;">${finalizados.length}</h2></div>
    `;

    const lista = filtro === 'TODOS' ? conEstado : conEstado.filter(t => t.temp.code === filtro);
    document.getElementById('live-trips-list').innerHTML = lista.map(t => `
        <div class="card" style="padding:16px; border-left:5px solid ${t.temp.color};">
            <div style="display:flex; justify-content:space-between; align-items:center; margin-bottom:6px; gap:4px; flex-wrap:wrap;">
                <span class="badge" style="background:${t.temp.bg}; color:${t.temp.color};">${t.temp.label}</span>
                <span class="badge" style="background:${t.estado_pago === 'PAGADO' ? '#dcfce7' : '#fef3c7'}; color:${t.estado_pago === 'PAGADO' ? '#15803d' : '#b45309'};">${t.estado_pago}</span>
                <strong style="font-family:monospace; background:var(--dark); color:white; padding:2px 8px; border-radius:6px;">${t.codigo_reserva}</strong>
            </div>
            <h4 style="color:var(--primary); margin-bottom:4px;">${t.destino_nombre} (${t.pais})</h4>
            <p style="font-size:12px;"><strong>👤 Pasajero:</strong> ${t.cliente_nombre} (${t.cliente_tel || t.cliente_email})</p>
            <p style="font-size:12px;"><strong>📅 Inicio:</strong> ${t.fecha_salida} • <strong>Cierre:</strong> ${t.fecha_regreso || t.fecha_salida} (${t.duracion_dias} días)</p>
            <p style="font-size:12px;"><strong>💳 Pago:</strong> ${t.metodo_pago} • <strong>$${Number(t.total_pagado).toLocaleString()} MXN</strong></p>
        </div>
    `).join('') || '<p style="font-size:13px; color:#64748b;">No hay viajes en esta categoría.</p>';
}


// ==================== PANEL FINANCIERO EJECUTIVO Y GRÁFICAS (SOLO ADMIN) ====================
async function loadFinanceDashboard() {
    const res = await fetch('/api/admin/finance');
    const data = await res.json();
    const k = data.kpis;

    document.getElementById('finance-kpis').innerHTML = `
        <div class="card" style="padding:16px; border-top:4px solid var(--primary);">
            <span style="font-size:11px; color:#64748b; font-weight:700;">INGRESOS BRUTOS TOTALES</span>
            <h2 style="color:var(--primary); margin:4px 0;">$${k.ingresosBrutos.toLocaleString()} MXN</h2>
            <span style="font-size:11px; color:#64748b;">Ticket promedio: $${Math.round(k.ticketPromedio).toLocaleString()} MXN</span>
        </div>
        <div class="card" style="padding:16px; border-top:4px solid #f59e0b;">
            <span style="font-size:11px; color:#64748b; font-weight:700;">COSTO PROVEEDORES + GASTOS</span>
            <h2 style="color:#b45309; margin:4px 0;">$${k.egresosTotales.toLocaleString()} MXN</h2>
            <span style="font-size:11px; color:#64748b;">Proveedores: $${Math.round(k.costoProveedores).toLocaleString()} | Op: $${k.gastosOperativos.toLocaleString()}</span>
        </div>
        <div class="card" style="padding:16px; border-top:4px solid var(--success);">
            <span style="font-size:11px; color:#64748b; font-weight:700;">GANANCIA / UTILIDAD NETA</span>
            <h2 style="color:${k.utilidadNeta >= 0 ? 'var(--success)' : 'var(--danger)'}; margin:4px 0;">$${k.utilidadNeta.toLocaleString()} MXN</h2>
            <span style="font-size:11px; font-weight:700; color:var(--success);">Margen Neto: ${k.margenPorcentaje}%</span>
        </div>
    `;

    const maxVal = Math.max(k.ingresosBrutos, k.egresosTotales, 1);
    const renderBar = (label, val, color) => {
        const pct = Math.max(Math.round((Math.abs(val) / maxVal) * 100), 4);
        return `
            <div style="margin-bottom:12px;">
                <div style="display:flex; justify-content:space-between; font-size:12px; font-weight:700; margin-bottom:4px;">
                    <span>${label}</span><span>$${val.toLocaleString()} MXN</span>
                </div>
                <div style="background:#e2e8f0; border-radius:8px; height:18px; overflow:hidden;">
                    <div style="width:${pct}%; background:${color}; height:100%; border-radius:8px;"></div>
                </div>
            </div>
        `;
    };

    document.getElementById('chart-balance').innerHTML =
        renderBar('Ingresos por Ventas', k.ingresosBrutos, '#0f4c81') +
        renderBar('Costo Proveedores (Aerolíneas/Hoteles)', k.costoProveedores, '#f59e0b') +
        renderBar('Gastos Operativos Agencia', k.gastosOperativos, '#dc2626') +
        renderBar('Utilidad Neta Real', k.utilidadNeta, '#16a34a');

    const destEntries = Object.entries(data.porDestino);
    document.getElementById('chart-destinos').innerHTML = destEntries.map(([nombre, total]) =>
        renderBar(nombre, total, '#0ea5e9')
    ).join('') || '<p style="font-size:13px; color:#64748b;">Aún no hay ventas registradas para graficar.</p>';

    document.getElementById('expenses-table').innerHTML = `
        <table>
            <tr><th>Concepto</th><th>Categoría</th><th>Monto</th><th>Registró</th></tr>
            ${data.expenses.map(e => `
                <tr>
                    <td>${e.concepto}</td>
                    <td><span class="badge">${e.categoria}</span></td>
                    <td style="color:var(--danger); font-weight:700;">-$${Number(e.monto).toLocaleString()}</td>
                    <td>${e.registrado_por}</td>
                </tr>
            `).join('')}
        </table>
    `;
    document.getElementById('finance-trips-table').innerHTML = `
      <table>
          <tr>
              <th>Destino / Paquete</th>
              <th>Fechas (Salida - Regreso)</th>
              <th>Ocupación</th>
              <th>Estado Cupo</th>
              <th>Ingresos Brutos</th>
              <th>Ganancia Neta Estimada</th>
          </tr>
          ${data.viajesDetalle.map(v => `
              <tr>
                  <td><strong>${v.destino_nombre}</strong><br><span style="font-size:11px; color:#64748b;">${v.titulo}</span></td>
                  <td>${v.fecha_inicio || '-'} al ${v.fecha_cierre || '-'}</td>
                  <td><strong>${v.vendidos}</strong> / ${v.cupo_total} lugares</td>
                  <td>
                      <span class="badge" style="background:${v.cupos_disponibles > 0 ? '#dcfce7' : '#fee2e2'}; color:${v.cupos_disponibles > 0 ? '#15803d' : '#b91c1c'};">
                          ${v.cupos_disponibles > 0 ? `${v.cupos_disponibles} libres` : 'AGOTADO'}
                      </span>
                  </td>
                  <td><strong>$${v.ingresos_viaje.toLocaleString()} MXN</strong></td>
                  <td style="color:var(--success); font-weight:800;">+$${Math.round(v.ganancia_neta).toLocaleString()} MXN</td>
              </tr>
          `).join('')}
      </table>
  `;
}

document.getElementById('finance-expense-form').addEventListener('submit', async e => {
    e.preventDefault();
    await fetch('/api/admin/expenses', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            concepto: document.getElementById('exp-concepto').value,
            categoria: document.getElementById('exp-cat').value,
            monto: Number(document.getElementById('exp-monto').value),
            registrado_por: currentUser.nombre
        })
    });
    e.target.reset();
    loadFinanceDashboard();
    alert("Gasto operativo registrado y descontado del balance.");
});
