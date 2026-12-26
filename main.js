
"use strict";

(() => {

    // =====================================================
    // 01. CONFIGURACIÓN GENERAL
    // =====================================================

    const $ = id => document.getElementById(id);

    if (typeof THREE === "undefined") {
        $("error").classList.remove("hidden");
        return;
    }

    const CONFIG = {
        roadWidth: 18,
        roadLength: 600,
        playerZ: 5,
        baseSpeed: 38,
        maxSpeed: 105,
        boostSpeed: 145,
        gravity: 28,
        jumpForce: 12,
        lateralSpeed: 18,
        maxParticles: 600,
        spawnDistance: 170,
        storageKey: "neon_overdrive_best_v1"
    };

    const clamp = (v, min, max) =>
        Math.max(min, Math.min(max, v));

    const lerp = (a, b, t) =>
        a + (b - a) * t;

    const random = (min, max) =>
        min + Math.random() * (max - min);

    const smooth = (speed, dt) =>
        1 - Math.exp(-speed * dt);

    const isMobile = matchMedia("(pointer: coarse)").matches;

    let bestScore = 0;

    try {
        bestScore = Number(
            localStorage.getItem(CONFIG.storageKey)
        ) || 0;
    } catch (error) {
        console.warn("Local storage unavailable.");
    }

    const models = [
        {name:"NEON STRIKER", color:0xff238c, price:0},
        {name:"CYBER PHANTOM", color:0x00eaff, price:250},
        {name:"TOXIC VIPER", color:0x39ff65, price:750},
        {name:"GOLDEN OVERDRIVE", color:0xffc340, price:1500}
    ];
    let profile = {credits:0, owned:[0], equipped:0};
    try {
        const saved = JSON.parse(localStorage.getItem("neon_overdrive_profile_v2"));
        if (saved && typeof saved === "object") {
            profile.credits = Number.isSafeInteger(saved.credits) ? Math.max(0,saved.credits) : 0;
            if (Array.isArray(saved.owned)) profile.owned = [...new Set([0,...saved.owned.filter(i => Number.isInteger(i) && models[i])])];
            if (profile.owned.includes(saved.equipped)) profile.equipped = saved.equipped;
        }
    } catch (error) {}
    function saveProfile() {
        try { localStorage.setItem("neon_overdrive_profile_v2", JSON.stringify(profile)); } catch (error) {}
    }
    let earnedCredits = 0;
    let adActive = false;
    let gameplayActive = false;
    let state = "menu";

    let score = 0;
    let multiplier = 1;
    let speed = CONFIG.baseSpeed;
    let distance = 0;
    let elapsed = 0;
    let worldTime = 0;
    let spawnTimer = 0;
    let turboEnergy = 100;
    let autoTurbo = 0;
    let boosting = false;
    let wasBoosting = false;
    let boostLocked = false;
    let shake = 0;
    let notificationTimer = 0;
    let deathTimer = 0;
    let lastTime = performance.now();

    let playerX = 0;
    let playerY = 0;
    let verticalVelocity = 0;
    let horizontalVelocity = 0;
    let targetX = 0;
    let touchSteering = false;
    let grounded = true;

    const keys = {
        left: false,
        right: false,
        boost: false
    };

    const obstacles = [];
    const scenery = [];
    const disposable = [];

    const lanes = [-6, 0, 6];

    const palette = new THREE.Color("#00f5ff");
    const secondaryPalette = new THREE.Color("#ff238c");

    $("menu-best").textContent = bestScore;
    $("best").textContent = bestScore;

    // =====================================================
    // 02. MOTOR GRÁFICO THREE.JS
    // =====================================================

    let renderer;

    try {
        renderer = new THREE.WebGLRenderer({
            antialias: !isMobile,
            alpha: false,
            powerPreference: "high-performance"
        });
    } catch (error) {
        $("error").classList.remove("hidden");
        return;
    }

    renderer.setPixelRatio(
        Math.min(
            window.devicePixelRatio || 1,
            isMobile ? 1.5 : 2
        )
    );

    renderer.setSize(innerWidth, innerHeight);

    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.3;

    $("game").appendChild(renderer.domElement);

    const scene = new THREE.Scene();

    scene.background = new THREE.Color("#090318");
    scene.fog = new THREE.FogExp2("#16092e", 0.008);

    const camera = new THREE.PerspectiveCamera(
        65,
        innerWidth / innerHeight,
        0.1,
        900
    );

    camera.position.set(0, 6.5, 15);
    camera.lookAt(0, 1, -22);

    const ambientLight = new THREE.AmbientLight(
        0x9977ff,
        2.1
    );

    scene.add(ambientLight);

    const moonLight = new THREE.DirectionalLight(
        0x8899ff,
        3
    );

    moonLight.position.set(-15, 30, -40);
    scene.add(moonLight);

    const pinkLight = new THREE.DirectionalLight(
        0xff2288,
        2.5
    );

    pinkLight.position.set(20, 8, 15);
    scene.add(pinkLight);

    // =====================================================
    // 03. MATERIALES Y UTILIDADES VISUALES
    // =====================================================

    function neonMaterial(color) {
        return new THREE.MeshBasicMaterial({
            color: color,
            toneMapped: false
        });
    }

    const cyanMaterial = neonMaterial(0x00f5ff);
    const pinkMaterial = neonMaterial(0xff238c);
    const orangeMaterial = neonMaterial(0xffb347);
    const whiteMaterial = neonMaterial(0xeaffff);

    const darkMaterial = new THREE.MeshStandardMaterial({
        color: 0x161b36,
        metalness: 0.85,
        roughness: 0.27
    });

    const glassMaterial = new THREE.MeshStandardMaterial({
        color: 0x163f70,
        metalness: 0.65,
        roughness: 0.12,
        emissive: 0x005577,
        emissiveIntensity: 0.6
    });

    const unitBox = new THREE.BoxGeometry(1, 1, 1);

    function box(w, h, d, material, x = 0, y = 0, z = 0) {
        const mesh = new THREE.Mesh(unitBox, material);

        mesh.scale.set(w, h, d);
        mesh.position.set(x, y, z);

        return mesh;
    }

    function addEdges(mesh, color) {
        const geometry = new THREE.EdgesGeometry(
            mesh.geometry
        );

        const material = new THREE.LineBasicMaterial({
            color,
            transparent: true,
            opacity: 0.95,
            toneMapped: false
        });

        const edges = new THREE.LineSegments(
            geometry,
            material
        );

        mesh.add(edges);

        return edges;
    }

    // Textura de resplandor creada mediante Canvas.

    function createGlowTexture() {
        const canvas = document.createElement("canvas");

        canvas.width = 128;
        canvas.height = 128;

        const ctx = canvas.getContext("2d");

        const gradient = ctx.createRadialGradient(
            64, 64, 0,
            64, 64, 64
        );

        gradient.addColorStop(0, "rgba(255,255,255,1)");
        gradient.addColorStop(0.12, "rgba(255,255,255,0.9)");
        gradient.addColorStop(0.35, "rgba(255,255,255,0.3)");
        gradient.addColorStop(1, "rgba(255,255,255,0)");

        ctx.fillStyle = gradient;
        ctx.fillRect(0, 0, 128, 128);

        return new THREE.CanvasTexture(canvas);
    }

    const glowTexture = createGlowTexture();

    function glow(color, size, opacity = 0.7) {
        const material = new THREE.SpriteMaterial({
            map: glowTexture,
            color,
            transparent: true,
            opacity,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false
        });

        const sprite = new THREE.Sprite(material);

        sprite.scale.set(size, size, 1);

        return sprite;
    }

    // =====================================================
    // 04. CIELO SYNTHWAVE CON SHADER
    // =====================================================

    const skyMaterial = new THREE.ShaderMaterial({
        side: THREE.BackSide,
        depthWrite: false,
        uniforms: {
            uTime: { value: 0 }
        },

        vertexShader: `
            varying vec3 vPosition;

            void main() {
                vPosition = position;

                gl_Position = projectionMatrix
                    * modelViewMatrix
                    * vec4(position, 1.0);
            }
        `,

        fragmentShader: `
            varying vec3 vPosition;
            uniform float uTime;

            float hash(vec2 p) {
                return fract(
                    sin(dot(p, vec2(127.1, 311.7)))
                    * 43758.5453
                );
            }

            void main() {
                vec3 dir = normalize(vPosition);

                float h = max(dir.y, 0.0);

                vec3 horizon = vec3(0.25, 0.025, 0.24);
                vec3 zenith = vec3(0.008, 0.005, 0.055);

                vec3 color = mix(
                    horizon,
                    zenith,
                    pow(h, 0.45)
                );

                vec2 starUV = vec2(
                    atan(dir.z, dir.x),
                    asin(dir.y)
                ) * 180.0;

                vec2 cell = floor(starUV);
                vec2 local = fract(starUV) - 0.5;

                float star = step(0.992, hash(cell));

                star *= 1.0 - smoothstep(
                    0.015, 0.11, length(local)
                );

                star *= smoothstep(0.04, 0.25, h);

                float twinkle = 0.65 + 0.35 * sin(
                    uTime * 1.5 + hash(cell) * 50.0
                );

                color += star * twinkle * vec3(
                    0.7, 0.85, 1.0
                );

                gl_FragColor = vec4(color, 1.0);
            }
        `
    });

    const sky = new THREE.Mesh(
        new THREE.SphereGeometry(480, 32, 24),
        skyMaterial
    );

    scene.add(sky);

    // =====================================================
    // 05. SOL SYNTHWAVE
    // =====================================================

    const sunMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        toneMapped: false,

        vertexShader: `
            varying vec2 vUv;

            void main() {
                vUv = uv;

                gl_Position = projectionMatrix
                    * modelViewMatrix
                    * vec4(position, 1.0);
            }
        `,

        fragmentShader: `
            varying vec2 vUv;

            void main() {
                vec2 p = vUv * 2.0 - 1.0;

                float radius = length(p);

                if (radius > 1.0) discard;

                vec3 top = vec3(1.0, 0.82, 0.18);
                vec3 bottom = vec3(1.0, 0.02, 0.35);

                vec3 color = mix(
                    bottom,
                    top,
                    vUv.y
                );

                if (vUv.y < 0.53) {
                    float stripe = fract(vUv.y * 19.0);

                    float gap = mix(
                        0.58, 0.12, vUv.y * 2.0
                    );

                    if (stripe < gap) discard;
                }

                float edge = 1.0 - smoothstep(
                    0.985, 1.0, radius
                );

                gl_FragColor = vec4(color, edge);
            }
        `
    });

    const sun = new THREE.Mesh(
        new THREE.PlaneGeometry(125, 125),
        sunMaterial
    );

    sun.position.set(0, 48, -310);

    const sunGlow = glow(0xff287f, 230, 0.6);

    sunGlow.position.set(0, 48, -315);

    scene.add(sunGlow);
    scene.add(sun);

    // =====================================================
    // 06. PISTA INFINITA CON SHADER NEÓN
    // =====================================================

    const roadUniforms = {
        uDistance: { value: 0 },
        uColor: { value: palette.clone() },
        uSecondary: { value: secondaryPalette.clone() },
        uBoost: { value: 0 },
        uWidth: { value: CONFIG.roadWidth }
    };

    const roadMaterial = new THREE.ShaderMaterial({
        uniforms: roadUniforms,

        vertexShader: `
            varying vec3 vWorld;

            void main() {
                vec4 world = modelMatrix
                    * vec4(position, 1.0);

                vWorld = world.xyz;

                gl_Position = projectionMatrix
                    * viewMatrix
                    * world;
            }
        `,

        fragmentShader: `
            uniform float uDistance;
            uniform float uBoost;
            uniform float uWidth;

            uniform vec3 uColor;
            uniform vec3 uSecondary;

            varying vec3 vWorld;

            float gridLine(float x, float width) {
                float f = abs(fract(x - 0.5) - 0.5);

                return 1.0 - smoothstep(
                    width,
                    width * 2.0,
                    f
                );
            }

            void main() {
                float x = vWorld.x;
                float z = vWorld.z - uDistance;

                float gx = gridLine(x / 3.0, 0.012);
                float gz = gridLine(z / 5.0, 0.012);

                float grid = max(gx, gz);

                float edge = 1.0 - smoothstep(
                    0.035,
                    0.15,
                    abs(abs(x) - uWidth * 0.5)
                );

                float lane = 1.0 - smoothstep(
                    0.025,
                    0.09,
                    abs(abs(x) - 3.0)
                );

                lane *= step(0.42, fract(z / 9.0));

                float inside = 1.0 - step(
                    uWidth * 0.5, abs(x)
                );

                vec3 color = mix(
                    vec3(0.022, 0.007, 0.045),
                    vec3(0.012, 0.015, 0.035),
                    inside
                );

                color += grid * uColor
                    * mix(0.16, 0.42, inside);

                color += edge * uSecondary * 2.5;
                color += lane * uColor * 0.8;

                float glowEdge = exp(
                    -abs(abs(x) - uWidth * 0.5) * 4.0
                );

                color += glowEdge * uSecondary * 0.3;

                color += uBoost * grid * uColor * 0.5;

                float fog = 1.0 - exp(
                    -pow(abs(vWorld.z) * 0.008, 1.6)
                );

                color = mix(
                    color,
                    vec3(0.12, 0.035, 0.18),
                    fog
                );

                gl_FragColor = vec4(color, 1.0);
            }
        `
    });

    const road = new THREE.Mesh(
        new THREE.PlaneGeometry(
            500,
            CONFIG.roadLength
        ),
        roadMaterial
    );

    road.rotation.x = -Math.PI / 2;
    road.position.set(0, -0.05, -250);

    scene.add(road);

    // =====================================================
    // 07. MONTAÑAS WIREFRAME
    // =====================================================

    const mountainMaterial = new THREE.MeshBasicMaterial({
        color: 0x8e32c9,
        wireframe: true,
        transparent: true,
        opacity: 0.36
    });

    function createMountain(side, z) {
        const geometry = new THREE.PlaneGeometry(
            48, 65, 10, 12
        );

        geometry.rotateX(-Math.PI / 2);

        const positions = geometry.attributes.position;

        for (let i = 0; i < positions.count; i++) {
            const x = positions.getX(i);
            const zz = positions.getZ(i);

            const edge = clamp(
                (x + 24) / 48, 0, 1
            );

            const height =
                Math.sin(edge * Math.PI) *
                random(3, 21) +
                Math.sin(zz * 0.15) * 2;

            positions.setY(i, Math.max(0, height));
        }

        geometry.computeVertexNormals();

        const mountain = new THREE.Mesh(
            geometry,
            mountainMaterial
        );

        mountain.position.set(side * 40, -0.1, z);

        scene.add(mountain);

        scenery.push({
            mesh: mountain,
            loop: 520
        });
    }

    for (let i = 0; i < 8; i++) {
        createMountain(-1, -i * 65);
        createMountain(1, -i * 65);
    }

    // =====================================================
    // 08. CIUDAD CYBERPUNK PROCEDURAL
    // =====================================================

    const buildingMaterial = new THREE.MeshBasicMaterial({
        color: 0x100b25
    });

    function createBuilding(side, z) {
        const group = new THREE.Group();

        const width = random(3, 8);
        const height = random(6, 26);
        const depth = random(3, 9);

        const building = box(
            width,
            height,
            depth,
            buildingMaterial,
            0,
            height / 2,
            0
        );

        addEdges(
            building,
            Math.random() > 0.5
                ? 0x542aab
                : 0x245da8
        );

        group.add(building);

        const windowMaterial =
            Math.random() > 0.5
                ? cyanMaterial
                : pinkMaterial;

        const floors = Math.floor(height / 2.5);

        for (let i = 0; i < floors; i++) {
            if (Math.random() < 0.25) continue;

            const strip = box(
                width * 0.65,
                0.09,
                0.04,
                windowMaterial,
                0,
                1.6 + i * 2.4,
                depth / 2 + 0.03
            );

            group.add(strip);
        }

        if (Math.random() > 0.6) {
            group.add(
                box(
                    0.12, 3, 0.12,
                    pinkMaterial,
                    0, height + 1.5, 0
                )
            );

            const light = glow(0xff238c, 2, 0.6);

            light.position.y = height + 3;
            group.add(light);
        }

        group.position.set(
            side * random(15, 27),
            0,
            z
        );

        scene.add(group);

        scenery.push({
            mesh: group,
            loop: 500
        });
    }

    const buildingCount = isMobile ? 18 : 30;

    for (let i = 0; i < buildingCount; i++) {
        const z = -i * (500 / buildingCount);

        createBuilding(-1, z);
        createBuilding(1, z - 8);
    }

    // =====================================================
    // 09. PILARES LUMINOSOS DE LA CARRETERA
    // =====================================================

    for (let i = 0; i < 26; i++) {
        const group = new THREE.Group();

        for (const side of [-1, 1]) {
            group.add(
                box(
                    0.25, 2.8, 0.25,
                    darkMaterial,
                    side * 9.6, 1.4, 0
                )
            );

            group.add(
                box(
                    0.12, 2.3, 0.12,
                    cyanMaterial,
                    side * 9.6, 1.6, 0.15
                )
            );

            const light = glow(0x00f5ff, 2, 0.45);

            light.position.set(
                side * 9.6, 2.7, 0
            );

            group.add(light);
        }

        group.position.z = -i * 20;

        scene.add(group);

        scenery.push({
            mesh: group,
            loop: 520
        });
    }

    // =====================================================
    // 10. NAVE FUTURISTA DEL JUGADOR
    // =====================================================

    const player = new THREE.Group();
    const ship = new THREE.Group();

    player.add(ship);
    scene.add(player);

    player.position.set(0, 0.55, CONFIG.playerZ);

    const hullGeometry = new THREE.BufferGeometry();

    const hullVertices = new Float32Array([
        0, 0.05, -2.35,
        -1.05, -0.2, 1.4,
        1.05, -0.2, 1.4,
        0, 0.62, 0.65,
        -0.72, 0.27, -0.65,
        0.72, 0.27, -0.65,
        0, -0.28, -1.4
    ]);

    hullGeometry.setAttribute(
        "position",
        new THREE.BufferAttribute(hullVertices, 3)
    );

    hullGeometry.setIndex([
        0, 4, 5,
        4, 3, 5,
        4, 1, 3,
        5, 3, 2,
        1, 2, 3,
        0, 6, 4,
        0, 5, 6,
        4, 6, 1,
        5, 2, 6,
        1, 6, 2
    ]);

    hullGeometry.computeVertexNormals();

    const hull = new THREE.Mesh(
        hullGeometry,
        darkMaterial
    );

    ship.add(hull);
    addEdges(hull, 0x00eaff);

    const cockpit = new THREE.Mesh(
        new THREE.SphereGeometry(0.58, 16, 12),
        glassMaterial
    );

    cockpit.scale.set(0.8, 0.52, 1.5);
    cockpit.position.set(0, 0.45, -0.1);

    ship.add(cockpit);

    const engines = [];
    const engineGlows = [];

    for (const side of [-1, 1]) {
        const wing = box(
            1.1, 0.13, 1.8,
            darkMaterial,
            side * 1.05, -0.04, 0.55
        );

        wing.rotation.y = side * 0.35;
        ship.add(wing);

        addEdges(wing, 0xff238c);

        const engine = box(
            0.62, 0.48, 1.6,
            darkMaterial,
            side * 0.85, 0, 1.05
        );

        ship.add(engine);
        addEdges(engine, 0x00f5ff);

        ship.add(
            box(
                0.45, 0.3, 0.1,
                whiteMaterial,
                side * 0.85, 0, 1.9
            )
        );

        const flame = new THREE.Mesh(
            new THREE.ConeGeometry(0.27, 2.3, 12),
            new THREE.MeshBasicMaterial({
                color: 0x00dfff,
                transparent: true,
                opacity: 0.75,
                blending: THREE.AdditiveBlending,
                depthWrite: false,
                toneMapped: false
            })
        );

        flame.rotation.x = Math.PI / 2;

        flame.position.set(
            side * 0.85, 0, 3
        );

        ship.add(flame);
        engines.push(flame);

        const engineGlow = glow(
            0x00f5ff, 2.5, 0.9
        );

        engineGlow.position.set(
            side * 0.85, 0, 2
        );

        ship.add(engineGlow);
        engineGlows.push(engineGlow);
    }

    const underGlow = glow(0xff238c, 4, 0.5);

    underGlow.position.set(0, -0.3, 0.5);

    ship.add(underGlow);

    // Sombra suave bajo el vehículo.

    const shadow = new THREE.Mesh(
        new THREE.PlaneGeometry(4.5, 5),
        new THREE.MeshBasicMaterial({
            map: glowTexture,
            color: 0x000000,
            transparent: true,
            opacity: 0.65,
            depthWrite: false
        })
    );

    shadow.rotation.x = -Math.PI / 2;
    shadow.position.set(0, 0.02, CONFIG.playerZ);

    scene.add(shadow);

    // =====================================================
    // 11. ESTELA DE LUZ
    // =====================================================

    const trailLength = 55;

    const trailPositions = [
        new Float32Array(trailLength * 3),
        new Float32Array(trailLength * 3)
    ];

    const trailGeometries = [];
    const trails = [];

    for (let i = 0; i < 2; i++) {
        const geometry = new THREE.BufferGeometry();

        geometry.setAttribute(
            "position",
            new THREE.BufferAttribute(
                trailPositions[i], 3
            ).setUsage(THREE.DynamicDrawUsage)
        );

        const colors = new Float32Array(
            trailLength * 3
        );

        for (let j = 0; j < trailLength; j++) {
            const fade = 1 - j / trailLength;

            colors[j * 3] = 0.03 * fade;
            colors[j * 3 + 1] = fade;
            colors[j * 3 + 2] = fade;
        }

        geometry.setAttribute(
            "color",
            new THREE.BufferAttribute(colors, 3)
        );

        const material = new THREE.LineBasicMaterial({
            vertexColors: true,
            transparent: true,
            opacity: 0.9,
            blending: THREE.AdditiveBlending,
            depthWrite: false,
            toneMapped: false
        });

        const trail = new THREE.Line(
            geometry,
            material
        );

        trail.frustumCulled = false;

        scene.add(trail);

        trailGeometries.push(geometry);
        trails.push(trail);
    }

    function resetTrails() {
        for (let side = 0; side < 2; side++) {
            const data = trailPositions[side];

            for (let i = 0; i < trailLength; i++) {
                data[i * 3] =
                    playerX + (side ? 0.85 : -0.85);

                data[i * 3 + 1] = playerY + 0.55;

                data[i * 3 + 2] =
                    CONFIG.playerZ + 2 + i * 0.15;
            }

            trailGeometries[side]
                .attributes.position.needsUpdate = true;
        }
    }

    function updateTrails(dt, movement) {
        const offset = new THREE.Vector3();

        ship.updateWorldMatrix(true, false);

        for (let side = 0; side < 2; side++) {
            const data = trailPositions[side];

            for (let i = trailLength - 1; i > 0; i--) {
                data[i * 3] = data[(i - 1) * 3];

                data[i * 3 + 1] =
                    data[(i - 1) * 3 + 1];

                data[i * 3 + 2] =
                    data[(i - 1) * 3 + 2]
                    + movement * 0.65;
            }

            offset.set(
                side ? 0.85 : -0.85,
                0,
                1.9
            );

            ship.localToWorld(offset);

            data[0] = offset.x;
            data[1] = offset.y;
            data[2] = offset.z;

            trailGeometries[side]
                .attributes.position.needsUpdate = true;

            trails[side].material.opacity =
                boosting ? 1 : 0.65;
        }
    }

    resetTrails();

    // =====================================================
    // 12. SISTEMA DE PARTÍCULAS OPTIMIZADO
    // =====================================================

    const particleCount = CONFIG.maxParticles;

    const particlePositions = new Float32Array(
        particleCount * 3
    );

    const particleColors = new Float32Array(
        particleCount * 3
    );

    const particleSizes = new Float32Array(
        particleCount
    );

    const particleAlphas = new Float32Array(
        particleCount
    );

    const particlePool = [];

    for (let i = 0; i < particleCount; i++) {
        particlePool.push({
            life: 0,
            maxLife: 1,
            x: 0,
            y: 0,
            z: 0,
            vx: 0,
            vy: 0,
            vz: 0,
            size: 0,
            color: new THREE.Color()
        });
    }

    const particleGeometry = new THREE.BufferGeometry();

    particleGeometry.setAttribute(
        "position",
        new THREE.BufferAttribute(
            particlePositions, 3
        ).setUsage(THREE.DynamicDrawUsage)
    );

    particleGeometry.setAttribute(
        "aColor",
        new THREE.BufferAttribute(
            particleColors, 3
        ).setUsage(THREE.DynamicDrawUsage)
    );

    particleGeometry.setAttribute(
        "aSize",
        new THREE.BufferAttribute(
            particleSizes, 1
        ).setUsage(THREE.DynamicDrawUsage)
    );

    particleGeometry.setAttribute(
        "aAlpha",
        new THREE.BufferAttribute(
            particleAlphas, 1
        ).setUsage(THREE.DynamicDrawUsage)
    );

    const particleMaterial = new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        toneMapped: false,

        uniforms: {
            uPixelRatio: {
                value: renderer.getPixelRatio()
            }
        },

        vertexShader: `
            attribute vec3 aColor;
            attribute float aSize;
            attribute float aAlpha;

            uniform float uPixelRatio;

            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                vColor = aColor;
                vAlpha = aAlpha;

                vec4 mv = modelViewMatrix
                    * vec4(position, 1.0);

                gl_Position = projectionMatrix * mv;

                gl_PointSize = clamp(
                    aSize * 170.0
                    / max(1.0, -mv.z)
                    * uPixelRatio,
                    1.0, 90.0
                );
            }
        `,

        fragmentShader: `
            varying vec3 vColor;
            varying float vAlpha;

            void main() {
                float d = length(
                    gl_PointCoord - 0.5
                ) * 2.0;

                if (d > 1.0) discard;

                float a = pow(1.0 - d, 2.0);

                gl_FragColor = vec4(
                    vColor,
                    a * vAlpha
                );
            }
        `
    });

    const particles = new THREE.Points(
        particleGeometry,
        particleMaterial
    );

    particles.frustumCulled = false;
    scene.add(particles);

    let particleCursor = 0;

    function emitParticle(
        x, y, z,
        vx, vy, vz,
        color, size, life
    ) {
        const p = particlePool[particleCursor];

        particleCursor =
            (particleCursor + 1) % particleCount;

        p.x = x;
        p.y = y;
        p.z = z;

        p.vx = vx;
        p.vy = vy;
        p.vz = vz;

        p.life = life;
        p.maxLife = life;
        p.size = size;

        p.color.set(color);
    }

    function burst(x, y, z, color, count, force) {
        for (let i = 0; i < count; i++) {
            const angle = random(0, Math.PI * 2);

            const velocity = random(
                force * 0.25,
                force
            );

            emitParticle(
                x, y, z,
                Math.cos(angle) * velocity,
                random(-2, force),
                Math.sin(angle) * velocity,
                color,
                random(0.15, 0.65),
                random(0.3, 1.2)
            );
        }
    }

    function updateParticles(dt) {
        for (let i = 0; i < particleCount; i++) {
            const p = particlePool[i];

            if (p.life > 0) {
                p.life -= dt;

                p.x += p.vx * dt;
                p.y += p.vy * dt;
                p.z += p.vz * dt;

                p.vy -= 3 * dt;

                particlePositions[i * 3] = p.x;
                particlePositions[i * 3 + 1] = p.y;
                particlePositions[i * 3 + 2] = p.z;

                particleColors[i * 3] = p.color.r;
                particleColors[i * 3 + 1] = p.color.g;
                particleColors[i * 3 + 2] = p.color.b;

                particleSizes[i] = p.size;

                particleAlphas[i] = Math.max(
                    0, p.life / p.maxLife
                );
            } else {
                particleAlphas[i] = 0;
                particleSizes[i] = 0;
            }
        }

        particleGeometry.attributes
            .position.needsUpdate = true;

        particleGeometry.attributes
            .aColor.needsUpdate = true;

        particleGeometry.attributes
            .aSize.needsUpdate = true;

        particleGeometry.attributes
            .aAlpha.needsUpdate = true;
    }

    let exhaustAccumulator = 0;

    function emitExhaust(dt) {
        exhaustAccumulator += dt * (
            boosting ? 150 : 65
        );

        while (exhaustAccumulator >= 1) {
            exhaustAccumulator--;

            const side = Math.random() > 0.5 ? 1 : -1;

            emitParticle(
                playerX + side * 0.85 + random(-0.1, 0.1),
                playerY + 0.55,
                CONFIG.playerZ + 2,
                random(-0.7, 0.7),
                random(-0.4, 0.4),
                random(15, 30),
                models[profile.equipped].color,
                random(0.1, 0.35),
                random(0.2, 0.6)
            );
        }
    }

    // =====================================================
    // 13. LÍNEAS DE VELOCIDAD
    // =====================================================

    const streakCount = isMobile ? 40 : 85;

    const streakData = [];
    const streakPositions = new Float32Array(
        streakCount * 6
    );

    for (let i = 0; i < streakCount; i++) {
        streakData.push({
            x: random(-22, 22),
            y: random(0.3, 14),
            z: random(-130, 15)
        });
    }

    const streakGeometry = new THREE.BufferGeometry();

    streakGeometry.setAttribute(
        "position",
        new THREE.BufferAttribute(
            streakPositions, 3
        ).setUsage(THREE.DynamicDrawUsage)
    );

    const streakMaterial = new THREE.LineBasicMaterial({
        color: 0x7aeaff,
        transparent: true,
        opacity: 0,
        blending: THREE.AdditiveBlending,
        depthWrite: false
    });

    const streaks = new THREE.LineSegments(
        streakGeometry,
        streakMaterial
    );

    streaks.frustumCulled = false;
    scene.add(streaks);

    function updateStreaks(dt) {
        streakMaterial.opacity = lerp(
            streakMaterial.opacity,
            boosting ? 0.5 : 0.03,
            smooth(6, dt)
        );

        for (let i = 0; i < streakCount; i++) {
            const p = streakData[i];

            p.z += speed * dt * 1.5;

            if (p.z > 20) {
                p.z = random(-160, -100);
                p.x = random(-22, 22);
                p.y = random(0.3, 14);
            }

            const j = i * 6;

            streakPositions[j] = p.x;
            streakPositions[j + 1] = p.y;
            streakPositions[j + 2] = p.z;

            streakPositions[j + 3] = p.x;
            streakPositions[j + 4] = p.y;
            streakPositions[j + 5] =
                p.z - (boosting ? 8 : 2);
        }

        streakGeometry.attributes
            .position.needsUpdate = true;
    }

    // =====================================================
    // 14. OBSTÁCULOS Y COLECCIONABLES
    // =====================================================

    const obstacleMaterial = new THREE.MeshStandardMaterial({
        color: 0x38152d,
        metalness: 0.7,
        roughness: 0.3,
        emissive: 0xff003c,
        emissiveIntensity: 0.15
    });

    const orbGeometry = new THREE.IcosahedronGeometry(
        0.6, 1
    );

    const ringGeometry = new THREE.TorusGeometry(
        0.9, 0.055, 8, 32
    );

    const rampGeometry = new THREE.BufferGeometry();

    rampGeometry.setAttribute(
        "position",
        new THREE.Float32BufferAttribute([
            -2, 0, 2.5,
            2, 0, 2.5,
            -2, 1.3, -2.5,
            2, 1.3, -2.5,
            -2, 0, -2.5,
            2, 0, -2.5
        ], 3)
    );

    rampGeometry.setIndex([
        0, 1, 2,
        1, 3, 2,
        0, 2, 4,
        1, 5, 3,
        2, 3, 4,
        3, 5, 4,
        0, 4, 1,
        1, 4, 5
    ]);

    rampGeometry.computeVertexNormals();

    const rampMaterial = new THREE.MeshStandardMaterial({
        color: 0x103f52,
        metalness: 0.6,
        roughness: 0.4,
        emissive: 0x00aacc,
        emissiveIntensity: 0.3,
        side: THREE.DoubleSide
    });

    function createObstacle(type, x, z) {
        const group = new THREE.Group();

        const object = {
            type,
            mesh: group,
            baseX: x,
            width: 1.8,
            height: 1.8,
            depth: 0.8,
            phase: random(0, Math.PI * 2),
            amplitude: 0,
            collected: false
        };

        group.position.set(x, 0, z);

        if (type === "laser") {
            object.width = 2.2;
            object.height = 1.2;
            object.depth = 0.35;

            for (const side of [-1, 1]) {
                group.add(
                    box(
                        0.28, 1.4, 0.4,
                        darkMaterial,
                        side * 2, 0.7, 0
                    )
                );

                group.add(
                    box(
                        0.16, 1.2, 0.42,
                        pinkMaterial,
                        side * 2, 0.7, 0
                    )
                );
            }

            for (let i = 0; i < 3; i++) {
                const beam = box(
                    4, 0.07, 0.08,
                    pinkMaterial,
                    0, 0.3 + i * 0.4, 0
                );

                group.add(beam);
            }

            const laserGlow = glow(
                0xff0055, 4.5, 0.4
            );

            laserGlow.position.y = 0.7;
            laserGlow.scale.y = 1.8;

            group.add(laserGlow);
        }

        if (type === "block" || type === "moving") {
            object.width = 1.65;
            object.height = 2.3;
            object.depth = 1.15;

            const core = box(
                3.3, 2.3, 2.3,
                obstacleMaterial,
                0, 1.15, 0
            );

            addEdges(core, 0xff326e);
            group.add(core);

            const stripe = box(
                3.35, 0.12, 2.35,
                pinkMaterial,
                0, 1.2, 0
            );

            group.add(stripe);

            const light = glow(0xff0044, 3.2, 0.5);

            light.position.set(0, 1.2, 1.2);
            group.add(light);

            if (type === "moving") {
                object.amplitude = 2.1;
            }
        }

        if (type === "orb") {
            object.width = 0.9;
            object.height = 1.8;
            object.depth = 0.8;

            const orb = new THREE.Mesh(
                orbGeometry,
                cyanMaterial
            );

            orb.position.y = 1.15;
            group.add(orb);

            const ring = new THREE.Mesh(
                ringGeometry,
                whiteMaterial
            );

            ring.position.y = 1.15;
            ring.rotation.x = Math.PI / 3;

            group.add(ring);

            const ring2 = new THREE.Mesh(
                ringGeometry,
                pinkMaterial
            );

            ring2.position.y = 1.15;
            ring2.rotation.y = Math.PI / 2;

            group.add(ring2);

            const light = glow(0x00f5ff, 3.8, 0.8);

            light.position.y = 1.15;
            group.add(light);

            object.orb = orb;
            object.ring = ring;
            object.ring2 = ring2;
        }

        if (type === "ramp") {
            object.width = 2;
            object.height = 1.3;
            object.depth = 2.5;

            const ramp = new THREE.Mesh(
                rampGeometry,
                rampMaterial
            );

            addEdges(ramp, 0x00f5ff);

            group.add(ramp);

            for (let i = 0; i < 3; i++) {
                const zPos = 1.4 - i * 1.2;

                const arrow = new THREE.Group();

                for (const side of [-1, 1]) {
                    const line = box(
                        1.15, 0.07, 0.12,
                        cyanMaterial,
                        side * 0.45, 0, 0
                    );

                    line.rotation.y =
                        side * Math.PI / 4;

                    arrow.add(line);
                }

                arrow.position.set(
                    0,
                    (2.5 - zPos) / 5 * 1.3 + 0.05,
                    zPos
                );

                group.add(arrow);
            }
        }

        scene.add(group);
        obstacles.push(object);

        return object;
    }

    // Elimina únicamente los recursos exclusivos.
    // Las geometrías y materiales compartidos se conservan.

    function removeObstacle(index) {
        const object = obstacles[index];

        object.mesh.traverse(child => {
            if (child.isSprite) {
                child.material.dispose();
            }

            if (child.isLineSegments) {
                child.geometry.dispose();
                child.material.dispose();
            }
        });

        scene.remove(object.mesh);
        obstacles.splice(index, 1);
    }

    // =====================================================
    // 15. GENERACIÓN PROCEDURAL DE PATRONES
    // =====================================================

    function spawnPattern(z = -CONFIG.spawnDistance) {
        const difficulty = clamp(
            elapsed / 100, 0, 1
        );

        const safeLane = Math.floor(
            Math.random() * 3
        );

        const available = [0, 1, 2].filter(
            lane => lane !== safeLane
        );

        const roll = Math.random();

        if (roll < 0.22) {
            createObstacle(
                "laser",
                lanes[available[0]],
                z
            );

            createObstacle(
                "orb",
                lanes[safeLane],
                z - 5
            );
        }

        else if (roll < 0.43) {
            createObstacle(
                "block",
                lanes[available[0]],
                z
            );

            if (Math.random() < 0.5 + difficulty * 0.4) {
                createObstacle(
                    "block",
                    lanes[available[1]],
                    z
                );
            }

            createObstacle(
                "orb",
                lanes[safeLane],
                z - 5
            );
        }

        else if (roll < 0.60) {
            createObstacle(
                "moving",
                lanes[available[0]],
                z
            );

            createObstacle(
                "orb",
                lanes[safeLane],
                z - 7
            );
        }

        else if (roll < 0.78) {
            createObstacle(
                "ramp",
                lanes[safeLane],
                z
            );

            createObstacle(
                "laser",
                lanes[safeLane],
                z - 12
            );

            createObstacle(
                "orb",
                lanes[available[0]],
                z - 8
            );
        }

        else if (roll < 0.92) {
            createObstacle(
                "laser",
                lanes[available[0]],
                z
            );

            createObstacle(
                "block",
                lanes[available[1]],
                z
            );

            createObstacle(
                "orb",
                lanes[safeLane],
                z - 6
            );
        }

        else {
            for (let i = 0; i < 3; i++) {
                createObstacle(
                    "orb",
                    lanes[safeLane],
                    z - i * 7
                );
            }
        }
    }

    // =====================================================
    // 16. MOTOR DE AUDIO PROCEDURAL
    // =====================================================

    class SynthAudio {
        constructor() {
            this.ctx = null;
            this.master = null;
            this.musicGain = null;
            this.sfxGain = null;

            this.muted = false;
            this.playing = false;

            this.step = 0;
            this.nextNote = 0;

            this.tempo = 116;
            this.noiseBuffer = null;

            try {
                this.muted =
                    localStorage.getItem(
                        "neon_overdrive_mute"
                    ) === "1";
            } catch (error) {}
        }

        init() {
            if (this.ctx) {
                if (this.ctx.state === "suspended") {
                    this.ctx.resume().catch(() => {});
                }

                return;
            }

            const AudioContext =
                window.AudioContext ||
                window.webkitAudioContext;

            if (!AudioContext) return;

            try {
                this.ctx = new AudioContext();

                this.master = this.ctx.createGain();

                this.master.gain.value =
                    this.muted || adActive ? 0 : 0.48;

                const compressor =
                    this.ctx.createDynamicsCompressor();

                this.master.connect(compressor);
                compressor.connect(this.ctx.destination);

                this.musicGain = this.ctx.createGain();
                this.sfxGain = this.ctx.createGain();

                this.musicGain.gain.value = 0.4;
                this.sfxGain.gain.value = 0.65;

                this.musicGain.connect(this.master);
                this.sfxGain.connect(this.master);

                const sampleRate = this.ctx.sampleRate;

                this.noiseBuffer = this.ctx.createBuffer(
                    1, sampleRate, sampleRate
                );

                const data =
                    this.noiseBuffer.getChannelData(0);

                for (let i = 0; i < data.length; i++) {
                    data[i] = Math.random() * 2 - 1;
                }

                this.ctx.resume().catch(() => {});
            } catch (error) {
                console.warn("Audio unavailable.");
                this.ctx = null;
            }
        }

        tone(
            frequency,
            endFrequency,
            duration,
            type,
            volume,
            time,
            destination
        ) {
            if (!this.ctx) return;

            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();

            osc.type = type;

            osc.frequency.setValueAtTime(
                Math.max(1, frequency),
                time
            );

            osc.frequency.exponentialRampToValueAtTime(
                Math.max(1, endFrequency),
                time + duration
            );

            gain.gain.setValueAtTime(0.0001, time);

            gain.gain.exponentialRampToValueAtTime(
                Math.max(0.0001, volume),
                time + Math.min(0.012, duration * 0.2)
            );

            gain.gain.exponentialRampToValueAtTime(
                0.0001,
                time + duration
            );

            osc.connect(gain);

            gain.connect(
                destination || this.sfxGain
            );

            osc.start(time);
            osc.stop(time + duration + 0.02);

            osc.onended = () => {
                osc.disconnect();
                gain.disconnect();
            };
        }

        noise(duration, volume, frequency, time, dest) {
            if (!this.ctx || !this.noiseBuffer) return;

            const source = this.ctx.createBufferSource();
            const filter = this.ctx.createBiquadFilter();
            const gain = this.ctx.createGain();

            source.buffer = this.noiseBuffer;

            filter.type = "lowpass";
            filter.frequency.value = frequency;

            gain.gain.setValueAtTime(
                Math.max(volume, 0.0001),
                time
            );

            gain.gain.exponentialRampToValueAtTime(
                0.0001,
                time + duration
            );

            source.connect(filter);
            filter.connect(gain);
            gain.connect(dest || this.sfxGain);

            source.start(time);
            source.stop(time + duration);

            source.onended = () => {
                source.disconnect();
                filter.disconnect();
                gain.disconnect();
            };
        }

        midi(note) {
            return 440 * Math.pow(
                2, (note - 69) / 12
            );
        }

        start() {
            this.init();

            if (!this.ctx) return;

            this.playing = true;
            this.step = 0;
            this.nextNote = this.ctx.currentTime + 0.06;

            this.musicGain.gain.setTargetAtTime(
                0.4,
                this.ctx.currentTime,
                0.05
            );
        }

        stop() {
            this.playing = false;

            if (this.ctx) {
                this.musicGain.gain.setTargetAtTime(
                    0.0001,
                    this.ctx.currentTime,
                    0.04
                );
            }
        }

        resume() {
            this.init();

            if (!this.ctx) return;

            this.playing = true;
            this.nextNote = this.ctx.currentTime + 0.05;

            this.musicGain.gain.setTargetAtTime(
                0.4,
                this.ctx.currentTime,
                0.04
            );
        }

        toggle() {
            this.init();

            this.muted = !this.muted;

            if (this.ctx) {
                this.master.gain.setTargetAtTime(
                    this.muted || adActive ? 0 : 0.48,
                    this.ctx.currentTime,
                    0.03
                );
            }

            try {
                localStorage.setItem(
                    "neon_overdrive_mute",
                    this.muted ? "1" : "0"
                );
            } catch (error) {}

            updateMuteButton();
        }

        // Composición original de cuatro acordes.

        schedule() {
            if (!this.ctx || !this.playing) return;

            const now = this.ctx.currentTime;

            if (this.nextNote < now - 0.25) {
                this.nextNote = now + 0.04;
            }

            const interval = 60 / this.tempo / 4;

            const chords = [
                [45, 48, 52, 55],
                [41, 45, 48, 52],
                [48, 52, 55, 59],
                [43, 47, 50, 55]
            ];

            const pattern = [
                0, 2, 1, 3,
                2, 1, 3, 2,
                0, 1, 2, 3,
                2, 3, 1, 2
            ];

            let scheduled = 0;

            while (
                this.nextNote < now + 0.1 &&
                scheduled < 16
            ) {
                const s = this.step % 16;

                const chord = chords[
                    Math.floor(this.step / 16) % 4
                ];

                const t = this.nextNote;

                if (s % 4 === 0) {
                    this.tone(
                        120, 42, 0.17,
                        "sine", 0.65, t,
                        this.musicGain
                    );
                }

                if (s === 4 || s === 12) {
                    this.noise(
                        0.12, 0.23, 4200,
                        t, this.musicGain
                    );
                }

                if (s % 2 === 0) {
                    this.noise(
                        0.035, 0.065, 11000,
                        t, this.musicGain
                    );

                    const bass = this.midi(
                        chord[0] - 12
                    );

                    this.tone(
                        bass, bass, 0.21,
                        "triangle", 0.23, t,
                        this.musicGain
                    );
                }

                const arp = this.midi(
                    chord[pattern[s]] + 12
                );

                this.tone(
                    arp, arp, 0.16,
                    "triangle", 0.09, t,
                    this.musicGain
                );

                if (s === 0) {
                    for (const note of chord) {
                        const f = this.midi(note);

                        this.tone(
                            f, f, 1.8,
                            "sine", 0.055, t,
                            this.musicGain
                        );
                    }
                }

                this.step++;
                this.nextNote += interval;
                scheduled++;
            }
        }

        effect(name) {
            if (!this.ctx) return;

            const t = this.ctx.currentTime;

            if (name === "jump") {
                this.tone(
                    180, 680, 0.23,
                    "triangle", 0.32, t
                );
            }

            if (name === "collect") {
                [523.25, 659.25, 783.99, 1046.5]
                    .forEach((f, i) => {
                        this.tone(
                            f, f, 0.22,
                            "sine", 0.24,
                            t + i * 0.045
                        );
                    });
            }

            if (name === "boost") {
                this.tone(
                    80, 460, 0.45,
                    "sawtooth", 0.12, t
                );

                this.noise(
                    0.35, 0.16, 1800, t
                );
            }

            if (name === "crash") {
                this.noise(
                    0.8, 0.65, 1600, t
                );

                this.tone(
                    130, 28, 0.65,
                    "triangle", 0.55, t
                );
            }

            if (name === "click") {
                this.tone(
                    480, 650, 0.08,
                    "sine", 0.13, t
                );
            }
        }
    }

    const audio = new SynthAudio();

    // PORTAL SDK INTEGRATION: initialize the chosen SDK before calling its API.
    function onGameplayStart() {
        if (gameplayActive || adActive) return;
        gameplayActive = true;
        // Insert CrazyGames gameplayStart OR Poki gameplayStart here.
    }
    function onGameplayStop() {
        if (!gameplayActive) return;
        gameplayActive = false;
        // Insert CrazyGames gameplayStop OR Poki gameplayStop here.
    }
    // Connect these callbacks to the chosen SDK's actual ad lifecycle.
    function onAdStart() {
        adActive = true;
        if (state === "playing") pauseGame();
        if (audio.master) audio.master.gain.setValueAtTime(0, audio.ctx.currentTime);
    }
    function onAdEnd() {
        adActive = false;
        if (audio.master) audio.master.gain.setValueAtTime(audio.muted ? 0 : 0.48, audio.ctx.currentTime);
        // Stay paused until the player explicitly resumes.
    }
    Object.assign(window, {onGameplayStart,onGameplayStop,onAdStart,onAdEnd});
    function updateMuteButton() {
        $("mute").textContent =
            audio.muted ? "♪̸" : "♪";

        $("mute").setAttribute(
            "aria-label",
            audio.muted
                ? "Unmute audio"
                : "Mute audio"
        );

        $("mute").setAttribute(
            "aria-pressed",
            String(audio.muted)
        );
    }

    updateMuteButton();

    // =====================================================
    // 17. INTERFAZ Y NOTIFICACIONES
    // =====================================================

    function show(id, visible) {
        $(id).classList.toggle("hidden", !visible);
    }

    const variants = new THREE.Group(); ship.add(variants);
    function decorateShip(root, index, color) {
        const mat = new THREE.MeshStandardMaterial({color:0x24304a, metalness:.8, roughness:.25, emissive:color, emissiveIntensity:.25});
        const trim = neonMaterial(color);
        for (const side of [-1,1]) {
            const wing = box(index===1?1.8:1.0,.16,index===2?2.5:1.4,mat,side*1.1,.08,.5);
            wing.rotation.y=side*(index===2?.65:.3); root.add(wing);
            root.add(box(.12,.12,1.4,trim,side*1.45,.2,.6));
            if(index===3) root.add(box(.25,.65,1.3,mat,side*.95,.45,1));
        }
    }
    function applyModel() {
        while(variants.children.length){const child=variants.children[0]; variants.remove(child); child.material.dispose();}
        if(profile.equipped) decorateShip(variants,profile.equipped,models[profile.equipped].color);
        const color = models[profile.equipped].color;
        ship.traverse(obj => { if (obj.isLineSegments) obj.material.color.setHex(color); });
        underGlow.material.color.setHex(color);
        for (const flame of engines) flame.material.color.setHex(color);
        for (const glow of engineGlows) glow.material.color.setHex(color);
        const tint = new THREE.Color(color);
        for (const geometry of trailGeometries) {
            const attr = geometry.attributes.color;
            for (let i=0;i<trailLength;i++) {
                const fade=1-i/trailLength;
                attr.setXYZ(i,tint.r*fade,tint.g*fade,tint.b*fade);
            }
            attr.needsUpdate=true;
        }
    }
    const previewScene = new THREE.Scene();
    const previewCamera = new THREE.PerspectiveCamera(42,2.2,.1,30); previewCamera.position.set(4,4,7); previewCamera.lookAt(0,0,0);
    previewScene.add(new THREE.AmbientLight(0xffffff,2));
    const previewLight=new THREE.DirectionalLight(0xffffff,3); previewLight.position.set(3,5,4); previewScene.add(previewLight);
    const previewShips=models.map((model,i)=>{const g=new THREE.Group(); const core=new THREE.Mesh(hullGeometry,new THREE.MeshStandardMaterial({color:0x27334d,metalness:.7,roughness:.3,emissive:model.color,emissiveIntensity:.3}));g.add(core);decorateShip(g,i,model.color);g.add(box(.65,.35,1,glassMaterial,0,.4,0));return g;});
    let previewRenderer=null;
    function drawGarage(){
        if(state!=="garage") return;
        if(!previewRenderer){try{previewRenderer=new THREE.WebGLRenderer({alpha:true,antialias:true});previewRenderer.setSize(220,100,false);}catch(e){return;}}
        for(const canvas of document.querySelectorAll(".ship-preview-3d")){const g=previewShips[Number(canvas.dataset.model)];g.rotation.y=worldTime*.7;previewScene.add(g);previewRenderer.render(previewScene,previewCamera);canvas.getContext("2d").clearRect(0,0,220,100);canvas.getContext("2d").drawImage(previewRenderer.domElement,0,0);previewScene.remove(g);}
    }
    function updateCredits() {
        for (const id of ["menu-credits","hud-credits","garage-credits"]) $(id).textContent=profile.credits;
    }
    function renderGarage() {
        updateCredits();
        const root=$("garage-items"); root.replaceChildren();
        models.forEach((model,i)=>{
            const item=document.createElement("div"); item.className="garage-item";
            item.style.setProperty("--ship-color", "#"+model.color.toString(16).padStart(6,"0"));
            const preview=document.createElement("canvas"); preview.className="ship-preview-3d"; preview.width=220; preview.height=100; preview.dataset.model=i; preview.setAttribute("aria-hidden","true");
            const name=document.createElement("strong"); name.textContent=model.name;
            const button=document.createElement("button"); button.className="secondary-button";
            const owned=profile.owned.includes(i);
            button.textContent=profile.equipped===i?"EQUIPPED":owned?"EQUIP":"BUY · "+model.price;
            button.disabled=profile.equipped===i||(!owned&&profile.credits<model.price);
            button.onclick=()=>{
                if (!profile.owned.includes(i)) {
                    if (profile.credits<model.price) return;
                    profile.credits-=model.price; profile.owned.push(i);
                }
                profile.equipped=i; saveProfile(); applyModel(); renderGarage();
            };
            item.append(preview,name,button); root.append(item);
        });
    }
    $("garage-open").onclick=()=>{state="garage"; renderGarage(); setScreen(state);};
    $("garage-back").onclick=()=>{state="menu";setScreen(state);};
    function setScreen(screen) {
        show("garage-screen", screen === "garage");
        updateCredits();
        show("start-screen", screen === "menu");
        show("pause-screen", screen === "paused");
        show("gameover-screen", screen === "gameover");

        show("hud",
            screen === "playing" ||
            screen === "dying" ||
            screen === "paused"
        );

        show("pause", screen === "playing");

        show(
            "touch-controls",
            screen === "playing" && isMobile
        );
    }

    function notify(text, duration = 1.2) {
        $("notification").textContent = text;
        $("notification").style.opacity = "1";

        notificationTimer = duration;
    }

    function flash(color, intensity = 0.3) {
        $("flash").style.background = color;
        $("flash").style.opacity = intensity;
    }

    function updateHUD() {
        $("score").textContent = String(
            Math.floor(score)
        ).padStart(6, "0");

        $("multiplier").textContent =
            "×" + multiplier;

        $("best").textContent = Math.max(
            bestScore,
            Math.floor(score)
        );

        $("speed").textContent = Math.floor(
            speed * 3.6
        );

        $("speed-fill").style.width =
            clamp(
                speed / CONFIG.boostSpeed * 100,
                0, 100
            ) + "%";

        $("turbo-fill").style.width =
            clamp(turboEnergy, 0, 100) + "%";

        $("turbo-text").textContent =
            autoTurbo > 0
                ? autoTurbo.toFixed(1) + " S"
                : boosting
                    ? "ACTIVE"
                    : boostLocked
                        ? "RECHARGING"
                        : "READY";
    }

    // =====================================================
    // 18. GESTIÓN DE PARTIDAS
    // =====================================================

    function clearInput() {
        keys.left = false;
        keys.right = false;
        keys.boost = false;

        touchSteering = false;
        targetX = playerX;
    }

    let shield=0, magnet=0, slow=0, nextPower=8, sectorIndex=-1;
    const sectors=["CYBER CITY","SYNTH DESERT","NEON TUNNEL","ORBITAL HIGHWAY"];
    const arches=new THREE.Group(); scene.add(arches);
    for(let i=0;i<18;i++){const a=new THREE.Group();for(const side of [-1,1])a.add(box(.22,8,.22,cyanMaterial,side*10,4,0));a.add(box(20,.22,.22,cyanMaterial,0,8,0));a.position.z=-i*25;arches.add(a);}
    const shieldMesh=new THREE.Mesh(new THREE.SphereGeometry(2.3,16,12),new THREE.MeshBasicMaterial({color:0x44ddff,wireframe:true,transparent:true,opacity:.22}));player.add(shieldMesh);shieldMesh.visible=false;
    function updateExtras(dt){
        shield=Math.max(0,shield-dt);magnet=Math.max(0,magnet-dt);slow=Math.max(0,slow-dt);shieldMesh.visible=shield>0;
        const sector=Math.floor(elapsed/35)%4;
        if(sector!==sectorIndex){sectorIndex=sector; $("sector").textContent=sectors[sector]; notify(sectors[sector],2);}
        arches.visible=sector===2; sun.visible=sector!==2; sunGlow.visible=sector!==2;
        for(const item of scenery){const m=item.mesh;m.visible=sector===0|| (sector===1?m.isMesh:sector===2?!m.isMesh:!m.isMesh&&m.children.length===6);}
        for(const a of arches.children){a.position.z+=speed*dt; if(a.position.z>30)a.position.z-=450;}
        $("power-status").textContent=[shield>0?"SHIELD "+Math.ceil(shield):"",magnet>0?"MAGNET "+Math.ceil(magnet):"",slow>0?"SLOW TIME "+Math.ceil(slow):""].filter(Boolean).join(" · ");
        if(elapsed>=nextPower){nextPower+=14;const o=createObstacle("orb",lanes[Math.floor(Math.random()*3)],-145);o.power=["shield","magnet","slow"][Math.floor(Math.random()*3)];o.mesh.scale.setScalar(1.35);const marker=glow(o.power==="shield"?0x44ff88:o.power==="magnet"?0xffcc00:0xbb55ff,5,.9);marker.position.y=1.2;o.mesh.add(marker);}
    }
    function resetGame() {
        shield=magnet=slow=0;nextPower=8;sectorIndex=-1;shieldMesh.visible=false;arches.visible=false;sun.visible=sunGlow.visible=true;for(const item of scenery)item.mesh.visible=true;
        while (obstacles.length) {
            removeObstacle(obstacles.length - 1);
        }

        for (const particle of particlePool) {
            particle.life = 0;
        }

        earnedCredits = 0;
        score = 0;
        multiplier = 1;
        speed = CONFIG.baseSpeed;
        distance = 0;
        elapsed = 0;
        spawnTimer = 0;

        turboEnergy = 100;
        autoTurbo = 0;
        boosting = false;
        wasBoosting = false;
        boostLocked = false;

        shake = 0;
        deathTimer = 0;
        notificationTimer = 0;
        exhaustAccumulator = 0;

        playerX = 0;
        playerY = 0;
        targetX = 0;
        verticalVelocity = 0;
        horizontalVelocity = 0;

        grounded = true;

        player.visible = true;
        shadow.visible = true;

        player.position.set(
            0, 0.55, CONFIG.playerZ
        );

        ship.rotation.set(0, 0, 0);

        camera.position.set(0, 6.5, 15);
        camera.fov = 65;
        camera.updateProjectionMatrix();

        palette.set("#00f5ff");
        secondaryPalette.set("#ff238c");

        roadUniforms.uDistance.value = 0;

        for (const trail of trails) {
            trail.visible = true;
        }

        resetTrails();
        clearInput();

        $("notification").style.opacity = "0";
        $("flash").style.opacity = "0";

        updateParticles(0);

        // Primeros patrones con distancia de reacción.

        createObstacle("orb", 0, -28);
        createObstacle("laser", -6, -62);
        createObstacle("block", 6, -95);

        spawnPattern(-130);
        spawnPattern(-170);

        spawnTimer = 1.1;

        updateHUD();
    }

    function startGame() {
        if (adActive) return;
        audio.init();

        resetGame();

        state = "playing";
        setScreen(state);

        onGameplayStart();
        audio.start();
        audio.effect("click");

        let seen=false;try{seen=localStorage.getItem("neon_tutorial_v3")==="1";localStorage.setItem("neon_tutorial_v3","1");}catch(e){} 
        notify(seen?"OVERDRIVE!":isMobile?"SWIPE TO STEER · SWIPE UP TO JUMP":"A / D TO STEER · SPACE TO JUMP · SHIFT TO BOOST",seen?1.4:5);

        lastTime = performance.now();
    }

    function pauseGame() {
        if (state !== "playing") return;

        state = "paused";
        onGameplayStop();

        clearInput();
        audio.stop();
        setScreen(state);
    }

    function resumeGame() {
        if (state !== "paused" || adActive) return;

        state = "playing";

        onGameplayStart();
        audio.resume();
        setScreen(state);

        lastTime = performance.now();
    }

    function goHome() {
        onGameplayStop();
        audio.stop();

        resetGame();

        state = "menu";

        setScreen(state);

        $("menu-best").textContent = bestScore;
    }

    function crash() {
        if (state !== "playing") return;

        state = "dying";
        onGameplayStop();

        deathTimer = 0.85;
        shake = 1.1;

        boosting = false;

        player.visible = false;
        shadow.visible = false;

        for (const trail of trails) {
            trail.visible = false;
        }

        burst(
            playerX,
            playerY + 0.6,
            CONFIG.playerZ,
            0xff238c,
            120,
            13
        );

        burst(
            playerX,
            playerY + 0.6,
            CONFIG.playerZ,
            0x00f5ff,
            100,
            11
        );

        burst(
            playerX,
            playerY + 0.6,
            CONFIG.playerZ,
            0xffce73,
            65,
            9
        );

        flash("#ff397f", 0.5);

        audio.stop();
        audio.effect("crash");

        clearInput();
        setScreen(state);
    }

    function finishGame() {
        const finalScore = Math.floor(score);

        const newRecord = finalScore > bestScore;

        if (newRecord) {
            bestScore = finalScore;

            try {
                localStorage.setItem(
                    CONFIG.storageKey,
                    String(bestScore)
                );
            } catch (error) {}
        }

        $("run-credits").textContent = earnedCredits;
        $("final-score").textContent = finalScore;
        $("final-best").textContent = bestScore;
        $("menu-best").textContent = bestScore;

        show("new-record", newRecord);

        state = "gameover";
        setScreen(state);
    }

    // =====================================================
    // 19. CONTROLES DE TECLADO
    // =====================================================

    function jump(force = CONFIG.jumpForce) {
        if (state !== "playing" || !grounded) return;

        grounded = false;
        verticalVelocity = force;

        audio.effect("jump");

        burst(
            playerX, 0.15, CONFIG.playerZ,
            0x00f5ff, 14, 3
        );
    }

    const controlledKeys = [
        "KeyA", "KeyD",
        "ArrowLeft", "ArrowRight",
        "ArrowUp", "ArrowDown",
        "Space",
        "ShiftLeft", "ShiftRight",
        "Escape", "KeyP"
    ];

    const pressedCodes = new Set();

    function syncKeyboard() {
        keys.left =
            pressedCodes.has("KeyA") ||
            pressedCodes.has("ArrowLeft");

        keys.right =
            pressedCodes.has("KeyD") ||
            pressedCodes.has("ArrowRight");

        keys.boost =
            pressedCodes.has("ShiftLeft") ||
            pressedCodes.has("ShiftRight") ||
            pressedCodes.has("ArrowDown");
    }

    window.addEventListener("keydown", event => {
        if (controlledKeys.includes(event.code)) {
            event.preventDefault();
        }

        if (event.code === "KeyM" && !event.repeat) {
            audio.toggle();
        }

        if (
            event.code === "Escape" ||
            event.code === "KeyP"
        ) {
            if (event.repeat) return;

            if (state === "playing") pauseGame();
            else if (state === "paused") resumeGame();

            return;
        }

        if (state !== "playing") {
            if (event.repeat) return;

            if (
                event.code === "Enter" ||
                event.code === "Space"
            ) {
                if (
                    state === "menu" ||
                    state === "gameover"
                ) {
                    startGame();
                } else if (state === "paused") {
                    resumeGame();
                }
            }

            return;
        }

        pressedCodes.add(event.code);
        syncKeyboard();

        if (keys.left || keys.right) {
            touchSteering = false;
        }

        if (
            event.code === "Space" ||
            event.code === "ArrowUp"
        ) {
            if (!event.repeat) jump();
        }
    });

    window.addEventListener("keyup", event => {
        pressedCodes.delete(event.code);
        syncKeyboard();
    });

    // =====================================================
    // 20. CONTROLES TÁCTILES Y GESTOS
    // =====================================================

    let gesture = null;

    renderer.domElement.addEventListener(
        "pointerdown",
        event => {
            if (state !== "playing") return;

            if (
                event.pointerType !== "touch" &&
                event.pointerType !== "pen"
            ) return;

            if (gesture) return;

            gesture = {
                id: event.pointerId,
                startX: event.clientX,
                startY: event.clientY,
                initialPlayerX: playerX,
                jumped: false,
                boosted: false
            };

            renderer.domElement.setPointerCapture(
                event.pointerId
            );
        }
    );

    renderer.domElement.addEventListener(
        "pointermove",
        event => {
            if (
                !gesture ||
                gesture.id !== event.pointerId ||
                state !== "playing"
            ) return;

            const dx =
                event.clientX - gesture.startX;

            const dy =
                event.clientY - gesture.startY;

            if (
                Math.abs(dx) > 8 &&
                Math.abs(dx) > Math.abs(dy) * 0.7
            ) {
                touchSteering = true;

                targetX = clamp(
                    gesture.initialPlayerX +
                    dx / innerWidth * 27,
                    -7.7, 7.7
                );
            }

            if (dy < -40 && !gesture.jumped) {
                jump();
                gesture.jumped = true;
            }

            if (dy > 50 && !gesture.boosted) {
                keys.boost = true;
                gesture.boosted = true;
            }
        }
    );

    function endGesture(event) {
        if (
            !gesture ||
            gesture.id !== event.pointerId
        ) return;

        if (gesture.boosted) {
            keys.boost = false;
        }

        gesture = null;
    }

    renderer.domElement.addEventListener(
        "pointerup", endGesture
    );

    renderer.domElement.addEventListener(
        "pointercancel", endGesture
    );

    renderer.domElement.addEventListener(
        "lostpointercapture", endGesture
    );

    document.querySelectorAll(
        "[data-control]"
    ).forEach(button => {
        const control = button.dataset.control;

        button.addEventListener(
            "pointerdown",
            event => {
                event.preventDefault();
                event.stopPropagation();

                if (state !== "playing") return;

                button.setPointerCapture(
                    event.pointerId
                );

                if (control === "jump") {
                    jump();
                } else {
                    keys[control] = true;

                    if (
                        control === "left" ||
                        control === "right"
                    ) {
                        touchSteering = false;
                    }
                }
            }
        );

        const release = event => {
            event.preventDefault();

            if (control !== "jump") {
                keys[control] = false;
            }
        };

        button.addEventListener("pointerup", release);
        button.addEventListener("pointercancel", release);
        button.addEventListener(
            "lostpointercapture", release
        );
    });

    // =====================================================
    // 21. BOTONES Y EVENTOS DEL NAVEGADOR
    // =====================================================

    $("play").addEventListener("click", startGame);
    $("restart").addEventListener("click", startGame);

    $("pause").addEventListener("click", pauseGame);
    $("resume").addEventListener("click", resumeGame);

    $("home").addEventListener("click", goHome);
    $("quit").addEventListener("click", goHome);

    $("mute").addEventListener(
        "click",
        () => audio.toggle()
    );

    function handleFocusLoss() {
        pressedCodes.clear();
        clearInput();
        gesture = null;

        if (state === "playing") {
            pauseGame();
        }
    }

    window.addEventListener(
        "blur",
        handleFocusLoss
    );

    document.addEventListener(
        "visibilitychange",
        () => {
            if (document.hidden) {
                handleFocusLoss();
            }
        }
    );

    window.addEventListener("resize", () => {
        camera.aspect = innerWidth / innerHeight;

        camera.updateProjectionMatrix();

        renderer.setSize(innerWidth, innerHeight);
    });

    renderer.domElement.addEventListener(
        "webglcontextlost",
        event => {
            event.preventDefault();

            audio.stop();
            onGameplayStop();
            state = "error";

            show("error", true);
        }
    );

    document.addEventListener(
        "contextmenu",
        event => event.preventDefault()
    );

    // =====================================================
    // 22. FÍSICAS DEL VEHÍCULO
    // =====================================================

    function updatePlayer(dt) {
        let direction = 0;

        if (keys.left) direction--;
        if (keys.right) direction++;

        const lateralMultiplier =
            boosting ? 1.25 : 1;

        if (touchSteering) {
            horizontalVelocity = lerp(
                horizontalVelocity,
                clamp(
                    (targetX - playerX) * 12,
                    -22, 22
                ),
                smooth(12, dt)
            );
        } else {
            horizontalVelocity = lerp(
                horizontalVelocity,
                direction *
                    CONFIG.lateralSpeed *
                    lateralMultiplier,
                smooth(boosting ? 8 : 12, dt)
            );
        }

        playerX += horizontalVelocity * dt;

        playerX = clamp(playerX, -7.7, 7.7);

        if (
            Math.abs(playerX) >= 7.7 &&
            Math.sign(horizontalVelocity) ===
            Math.sign(playerX)
        ) {
            horizontalVelocity = 0;
        }

        if (!grounded) {
            verticalVelocity -= CONFIG.gravity * dt;
            playerY += verticalVelocity * dt;

            if (playerY <= 0) {
                playerY = 0;
                verticalVelocity = 0;
                grounded = true;

                shake = Math.max(shake, 0.09);

                burst(
                    playerX, 0.1, CONFIG.playerZ,
                    0x00eaff, 9, 2
                );
            }
        }

        const hover = Math.sin(
            worldTime * 8
        ) * 0.06;

        player.position.set(
            playerX,
            playerY + 0.55 + hover,
            CONFIG.playerZ
        );

        const tilt = clamp(
            -horizontalVelocity * 0.035,
            -0.55, 0.55
        );

        ship.rotation.z = lerp(
            ship.rotation.z,
            tilt,
            smooth(9, dt)
        );

        ship.rotation.y = lerp(
            ship.rotation.y,
            -horizontalVelocity * 0.013,
            smooth(8, dt)
        );

        ship.rotation.x = lerp(
            ship.rotation.x,
            clamp(
                verticalVelocity * 0.025,
                -0.22, 0.25
            ),
            smooth(6, dt)
        );

        shadow.position.x = playerX;

        shadow.material.opacity =
            0.65 / (1 + playerY * 0.6);

        shadow.scale.setScalar(
            1 + playerY * 0.12
        );

        for (let i = 0; i < engines.length; i++) {
            const flame = engines[i];

            const length =
                (boosting ? 2.1 : 0.8) +
                random(0, 0.35);

            flame.scale.set(
                boosting ? 1.3 : 1,
                length,
                boosting ? 1.3 : 1
            );

            flame.position.z =
                1.9 + length * 1.15;

            flame.material.color.set(
                models[profile.equipped].color
            );

            engineGlows[i].material.color.set(
                models[profile.equipped].color
            );

            engineGlows[i].scale.setScalar(
                boosting ? 4.2 : 2.5
            );
        }
    }

    // =====================================================
    // 23. TURBO Y DIFICULTAD PROGRESIVA
    // =====================================================

    function updateSpeed(dt) {
        autoTurbo = Math.max(0, autoTurbo - dt);

        if (boostLocked && turboEnergy >= 25) {
            boostLocked = false;
        }

        const manualBoost =
            keys.boost &&
            !boostLocked &&
            turboEnergy > 0;

        boosting = autoTurbo > 0 || manualBoost;

        if (manualBoost && autoTurbo <= 0) {
            turboEnergy -= dt * 32;

            if (turboEnergy <= 0) {
                turboEnergy = 0;
                boostLocked = true;
            }
        } else {
            turboEnergy += dt * (
                autoTurbo > 0 ? 8 : 14
            );
        }

        turboEnergy = clamp(turboEnergy, 0, 100);

        if (boosting && !wasBoosting) {
            audio.effect("boost");

            shake = Math.max(shake, 0.18);

            notify("OVERDRIVE ACTIVE", 0.9);
        }

        wasBoosting = boosting;

        const normalSpeed = Math.min(
            CONFIG.maxSpeed,
            CONFIG.baseSpeed + elapsed * 0.65
        );

        const desiredSpeed = boosting
            ? Math.min(
                CONFIG.boostSpeed,
                normalSpeed * 1.55 + 12
            )
            : normalSpeed;

        speed = lerp(
            speed,
            desiredSpeed,
            smooth(2.5, dt)
        );
    }

    // =====================================================
    // 24. COLISIONES Y RECOMPENSAS
    // =====================================================

    function collectOrb(object) {
        if(object.power){if(object.power==="shield")shield=12;if(object.power==="magnet")magnet=10;if(object.power==="slow")slow=6;}
        profile.credits += 10; earnedCredits += 10; saveProfile(); updateCredits();
        object.collected = true;

        multiplier = Math.min(
            10,
            multiplier + 1
        );

        score += 100 * multiplier;

        turboEnergy = Math.min(
            100,
            turboEnergy + 25
        );

        autoTurbo = Math.min(
            5,
            Math.max(autoTurbo, 2.5) + 0.4
        );

        audio.effect("collect");

        notify(
            (object.power ? object.power.toUpperCase()+" ACTIVE / " : "ENERGY +10 CREDITS / ×") + multiplier,
            1.1
        );

        burst(
            object.mesh.position.x,
            1.15,
            object.mesh.position.z,
            0x00f5ff,
            40,
            5
        );

        flash("#00eaff", 0.12);
    }

    function updateObstacles(dt, movement) {
        for (
            let i = obstacles.length - 1;
            i >= 0;
            i--
        ) {
            const object = obstacles[i];
            const mesh = object.mesh;

            const previousZ = mesh.position.z;

            mesh.position.z += movement;

            if (object.type === "moving") {
                mesh.position.x = clamp(
                    object.baseX +
                    Math.sin(
                        worldTime * 1.8 + object.phase
                    ) * object.amplitude,
                    -7, 7
                );
            }

            if (object.type === "orb") {
                if(magnet>0 && Math.abs(mesh.position.z-CONFIG.playerZ)<25) mesh.position.x=lerp(mesh.position.x,playerX,smooth(9,dt));
                mesh.position.y = Math.sin(
                    worldTime * 4 + object.phase
                ) * 0.15;

                object.orb.rotation.y += dt * 2;

                object.ring.rotation.z += dt * 2.5;
                object.ring2.rotation.x += dt * 1.8;
            }

            // Colisión barrida para evitar atravesar
            // obstáculos a velocidades altas.

            const zMin = CONFIG.playerZ -
                object.depth - 1.1;

            const zMax = CONFIG.playerZ +
                object.depth + 1.1;

            const overlapsZ =
                mesh.position.z >= zMin &&
                previousZ <= zMax;

            const overlapsX =
                Math.abs(
                    mesh.position.x - playerX
                ) < object.width + 0.75;

            if (
                overlapsZ &&
                overlapsX &&
                !object.collected
            ) {
                if (object.type === "orb") {
                    if (
                        Math.abs(
                            playerY + 0.55 -
                            (mesh.position.y + 1.15)
                        ) < 1.35
                    ) {
                        collectOrb(object);
                    }
                }

                else if (object.type === "ramp") {
                    if (playerY < 0.65) {
                        object.collected = true;

                        grounded = false;

                        verticalVelocity = clamp(
                            speed * 0.23,
                            15,
                            25
                        );

                        score += 75 * multiplier;

                        audio.effect("jump");

                        notify("PERFECT JUMP +75");

                        burst(
                            playerX,
                            0.3,
                            CONFIG.playerZ,
                            0x00f5ff,
                            25,
                            5
                        );
                    }
                }

                else {
                    const bottom = playerY + 0.25;

                    if (bottom < object.height) {
                        if(shield>0){shield=0;removeObstacle(i);notify("SHIELD SAVED YOU");continue;}
                        crash();
                        return;
                    }
                }
            }

            if (
                mesh.position.z > 28 ||
                (
                    object.type === "orb" &&
                    object.collected
                )
            ) {
                removeObstacle(i);
            }
        }
    }

    // =====================================================
    // 25. ACTUALIZACIÓN DEL ESCENARIO
    // =====================================================

    function updateWorld(dt, movement) {
        distance += movement;

        roadUniforms.uDistance.value =
            distance % 9000;

        roadUniforms.uBoost.value = lerp(
            roadUniforms.uBoost.value,
            boosting ? 1 : 0,
            smooth(4, dt)
        );

        for (const item of scenery) {
            item.mesh.position.z += movement;

            while (item.mesh.position.z > 55) {
                item.mesh.position.z -= item.loop;
            }
        }

        // La paleta cambia gradualmente con los puntos.

        const hue = (
            0.51 + score / 45000
        ) % 1;

        const targetColor = new THREE.Color();

        targetColor.setHSL(hue, 1, 0.55);

        palette.lerp(
            targetColor,
            smooth(1.5, dt)
        );

        targetColor.setHSL(
            (hue + 0.39) % 1,
            1,
            0.53
        );

        secondaryPalette.lerp(
            targetColor,
            smooth(1.5, dt)
        );

        roadUniforms.uColor.value.copy(palette);

        roadUniforms.uSecondary.value.copy(
            secondaryPalette
        );

        cyanMaterial.color.copy(palette);

        pinkMaterial.color.copy(
            secondaryPalette
        );

        mountainMaterial.color.copy(
            secondaryPalette
        ).multiplyScalar(0.6);

        skyMaterial.uniforms.uTime.value =
            worldTime;
    }

    // =====================================================
    // 26. CÁMARA CINEMÁTICA
    // =====================================================

    const cameraTarget = new THREE.Vector3();

    function updateCamera(dt) {
        const desiredFov =
            65 +
            (speed - CONFIG.baseSpeed) * 0.15 +
            (boosting ? 7 : 0);

        camera.fov = lerp(
            camera.fov,
            clamp(desiredFov, 65, 90),
            smooth(4, dt)
        );

        camera.updateProjectionMatrix();

        const targetCameraX = playerX * 0.35;

        const targetCameraY =
            6.5 + playerY * 0.4;

        const targetCameraZ =
            15 + (boosting ? 1.8 : 0);

        camera.position.x = lerp(
            camera.position.x,
            targetCameraX,
            smooth(5, dt)
        );

        camera.position.y = lerp(
            camera.position.y,
            targetCameraY,
            smooth(5, dt)
        );

        camera.position.z = lerp(
            camera.position.z,
            targetCameraZ,
            smooth(4, dt)
        );

        shake *= Math.exp(-5.5 * dt);

        camera.position.x +=
            random(-shake, shake) * 0.6;

        camera.position.y +=
            random(-shake, shake) * 0.6;

        cameraTarget.set(
            playerX * 0.18,
            0.9 + playerY * 0.15,
            -22
        );

        camera.lookAt(cameraTarget);

        camera.rotateZ(
            -horizontalVelocity * 0.0025
        );
    }

    // =====================================================
    // 27. BUCLE PRINCIPAL DE JUEGO
    // =====================================================

    function updateGame(dt) {
        elapsed += dt;

        updateSpeed(dt);
        updateExtras(dt);
        updatePlayer(dt);

        const movement = speed * dt * (slow>0?.55:1);

        score += movement * 0.45 * multiplier *
            (boosting ? 1.5 : 1);

        updateWorld(dt, movement);

        updateObstacles(dt, movement);

        if (state !== "playing") return;

        spawnTimer -= dt;

        if (spawnTimer <= 0) {
            spawnPattern();

            const difficulty = clamp(
                elapsed / 120, 0, 1
            );

            // Separación temporal para mantener
            // patrones esquivables incluso con turbo.

            spawnTimer = lerp(
                1.75, 0.95, difficulty
            ) + random(0.05, 0.25);
        }

        emitExhaust(dt);
        updateTrails(dt, movement);
        updateStreaks(dt);
        updateCamera(dt);

        updateHUD();
    }

    function updateMenu(dt) {
        speed = lerp(
            speed,
            24,
            smooth(2, dt)
        );

        updateWorld(dt, speed * dt);

        playerX = Math.sin(worldTime * 0.6) * 0.5;

        player.position.set(
            playerX,
            0.65 + Math.sin(worldTime * 3) * 0.1,
            CONFIG.playerZ
        );

        ship.rotation.z =
            Math.sin(worldTime * 0.6) * 0.06;

        emitExhaust(dt);

        updateTrails(dt, speed * dt);
        updateCamera(dt);
    }

    function updateDeath(dt) {
        deathTimer -= dt;

        speed = lerp(
            speed,
            0,
            smooth(5, dt)
        );

        updateWorld(dt, speed * dt);

        updateCamera(dt);
        updateStreaks(dt);

        if (deathTimer <= 0) {
            finishGame();
        }
    }

    // =====================================================
    // 28. RENDER LOOP
    // =====================================================

    let accumulator = 0;
    const FIXED_DT = 1 / 60;
    function animate(now) {
        requestAnimationFrame(animate);

        const frameDelta = Math.min(
            Math.max((now - lastTime) / 1000, 0),
            0.05
        );

        lastTime = now;

        if (
            state === "paused" ||
            state === "error" || adActive
        ) {
            accumulator = 0;
            return;
        }

        accumulator += frameDelta;
        while (accumulator >= FIXED_DT) {
        const dt = FIXED_DT;
        accumulator -= dt;
        worldTime += dt;

        if (state === "playing") {
            updateGame(dt);
        }

        else if (state === "menu" || state === "garage") {
            updateMenu(dt);
        }

        else if (state === "dying") {
            updateDeath(dt);
        }

        else if (state === "gameover") {
            updateCamera(dt);
        }

        updateParticles(dt);

        if (notificationTimer > 0) {
            notificationTimer -= dt;

            if (notificationTimer <= 0) {
                $("notification").style.opacity = "0";
            }
        }

        const flashOpacity = Number(
            $("flash").style.opacity
        ) || 0;

        if (flashOpacity > 0.001) {
            $("flash").style.opacity =
                Math.max(0, flashOpacity - dt * 2);
        }

        }
        audio.schedule();

        renderer.render(scene, camera);
        drawGarage();
    }

    // =====================================================
    // 29. INICIALIZACIÓN
    // =====================================================

    let quality=isMobile?"low":"medium";try{quality=localStorage.getItem("neon_quality_v3")||quality;}catch(e){}
    function applyQuality(){const q=$("quality").value;renderer.setPixelRatio(Math.min(devicePixelRatio||1,q==="low"?1:q==="ultra"?2:1.5));renderer.setSize(innerWidth,innerHeight);try{localStorage.setItem("neon_quality_v3",q);}catch(e){}}
    $("quality").value=["low","medium","ultra"].includes(quality)?quality:"medium";$("quality").onchange=applyQuality;applyQuality();
    resetGame();
    applyModel();

    state = "menu";

    setScreen(state);

    requestAnimationFrame(animate);

})();
