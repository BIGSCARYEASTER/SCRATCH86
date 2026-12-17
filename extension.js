
(function (Scratch) {
    'use strict';

    if (!Scratch.extensions.unsandboxed) {
        throw new Error('V86 PC must run unsandboxed.');
    }

    const V86_SCRIPT = 'https://copy.sh/v86/build/libv86.js';
    const V86_WASM = 'https://copy.sh/v86/build/v86.wasm';
    const BIOS = 'https://copy.sh/v86/bios/seabios.bin';
    const VGA_BIOS = 'https://copy.sh/v86/bios/vgabios.bin';
    const FREEDOS = 'https://copy.sh/v86/images/freedos722.img';

    let emulator = null;
    let windowElement = null;
    let screenElement = null;
    let status = 'Stopped';
    let scriptPromise = null;

    function loadV86() {
        if (window.V86) return Promise.resolve();

        if (!scriptPromise) {
            scriptPromise = new Promise((resolve, reject) => {
                const script = document.createElement('script');
                script.src = V86_SCRIPT;
                script.onload = () => {
                    if (window.V86) resolve();
                    else reject(new Error('V86 library did not initialize.'));
                };
                script.onerror = () => reject(
                    new Error('Could not load the V86 library.')
                );
                document.head.appendChild(script);
            });
        }

        return scriptPromise;
    }

    function createWindow() {
        if (windowElement) {
            windowElement.style.display = 'block';
            return;
        }

        const root = document.createElement('div');

        root.style.cssText = `
            position:fixed;
            left:50%;
            top:50%;
            transform:translate(-50%,-50%);
            width:min(900px,95vw);
            height:min(650px,90vh);
            background:#171717;
            border:2px solid #666;
            border-radius:8px;
            z-index:999999;
            display:flex;
            flex-direction:column;
            color:white;
            font-family:Arial,sans-serif;
            box-shadow:0 10px 50px #000;
            overflow:hidden;
        `;

        const bar = document.createElement('div');
        bar.style.cssText =
            'height:38px;background:#292929;display:flex;' +
            'align-items:center;padding:0 10px;gap:10px;flex-shrink:0;';

        const heading = document.createElement('b');
        heading.textContent = 'V86 Virtual PC';

        const state = document.createElement('span');
        state.textContent = status;
        state.style.color = '#aaa';
        state.style.fontSize = '12px';

        const fullscreen = document.createElement('button');
        fullscreen.textContent = 'Fullscreen';
        fullscreen.onclick = () => {
            if (windowElement.requestFullscreen) {
                windowElement.requestFullscreen();
            }
        };

        const close = document.createElement('button');
        close.textContent = 'Hide';
        close.onclick = () => {
            root.style.display = 'none';
        };

        [fullscreen, close].forEach(button => {
            button.style.marginLeft = 'auto';
            button.style.padding = '5px 10px';
        });

        const screen = document.createElement('div');
        screen.style.cssText = `
            flex:1;
            min-height:0;
            overflow:auto;
            display:flex;
            justify-content:center;
            align-items:center;
            background:black;
        `;

        const vga = document.createElement('div');
        vga.className = 'screen';
        vga.style.cssText = 'max-width:100%;max-height:100%;';

        screen.appendChild(vga);
        bar.append(heading, state, fullscreen, close);
        root.append(bar, screen);
        document.body.appendChild(root);

        windowElement = root;
        screenElement = vga;

        root._state = state;
    }

    function setStatus(value) {
        status = value;
        if (windowElement && windowElement._state) {
            windowElement._state.textContent = value;
        }
    }

    async function boot(url) {
        if (!url) throw new Error('Disk image URL is empty.');

        if (emulator) {
            await emulator.destroy();
            emulator = null;
        }

        createWindow();
        setStatus('Loading emulator...');

        try {
            await loadV86();

            setStatus('Loading disk image...');

            emulator = new window.V86({
                wasm_path: V86_WASM,

                memory_size: 64 * 1024 * 1024,
                vga_memory_size: 8 * 1024 * 1024,

                bios: { url: BIOS },
                vga_bios: { url: VGA_BIOS },

                hda: {
                    url: url,
                    async: true
                },

                screen: {
                    container: screenElement,
                    scaling: 1
                },

                autostart: true,
                disable_keyboard: false,
                disable_mouse: false,
                disable_speaker: false
            });

            emulator.add_listener('emulator-ready', () => {
                setStatus('Ready');
            });

            emulator.add_listener('emulator-started', () => {
                setStatus('Running');
            });

            emulator.add_listener('emulator-stopped', () => {
                setStatus('Paused');
            });

            emulator.add_listener('download-progress', data => {
                if (data.lengthComputable && data.total > 0) {
                    const percent = Math.round(
                        data.loaded / data.total * 100
                    );
                    setStatus('Downloading: ' + percent + '%');
                }
            });

            emulator.add_listener('download-error', () => {
                setStatus('Download error');
            });

        } catch (error) {
            setStatus('Error: ' + error.message);
            throw error;
        }
    }

    const keys = {
        'ENTER': [0x1C, 0x9C],
        'ESC': [0x01, 0x81],
        'ESCAPE': [0x01, 0x81],
        'SPACE': [0x39, 0xB9],
        'BACKSPACE': [0x0E, 0x8E],
        'TAB': [0x0F, 0x8F],
        'UP': [0xE0, 0x48, 0xE0, 0xC8],
        'DOWN': [0xE0, 0x50, 0xE0, 0xD0],
        'LEFT': [0xE0, 0x4B, 0xE0, 0xCB],
        'RIGHT': [0xE0, 0x4D, 0xE0, 0xCD],
        'F1': [0x3B, 0xBB],
        'F2': [0x3C, 0xBC],
        'F3': [0x3D, 0xBD],
        'F4': [0x3E, 0xBE],
        'F5': [0x3F, 0xBF],
        'F6': [0x40, 0xC0],
        'F7': [0x41, 0xC1],
        'F8': [0x42, 0xC2],
        'F9': [0x43, 0xC3],
        'F10': [0x44, 0xC4]
    };

    class V86Extension {
        getInfo() {
            return {
                id: 'v86pc',
                name: 'V86 Virtual PC',
                color1: '#2864a5',
                color2: '#174675',
                blocks: [
                    {
                        opcode: 'bootURL',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'boot PC from disk image URL [URL]',
                        arguments: {
                            URL: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: FREEDOS
                            }
                        }
                    },
                    {
                        opcode: 'bootFreeDOS',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'boot FreeDOS'
                    },
                    {
                        opcode: 'typeText',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'type [TEXT]',
                        arguments: {
                            TEXT: {
                                type: Scratch.ArgumentType.STRING,
                                defaultValue: 'HELLO'
                            }
                        }
                    },
                    {
                        opcode: 'pressKey',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'press key [KEY]',
                        arguments: {
                            KEY: {
                                type: Scratch.ArgumentType.STRING,
                                menu: 'keyMenu'
                            }
                        }
                    },
                    {
                        opcode: 'pausePC',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'pause PC'
                    },
                    {
                        opcode: 'resumePC',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'resume PC'
                    },
                    {
                        opcode: 'rebootPC',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'reboot PC'
                    },
                    {
                        opcode: 'closePC',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'close PC'
                    },
                    {
                        opcode: 'showPC',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'show PC screen'
                    },
                    {
                        opcode: 'hidePC',
                        blockType: Scratch.BlockType.COMMAND,
                        text: 'hide PC screen'
                    },
                    {
                        opcode: 'isRunning',
                        blockType: Scratch.BlockType.BOOLEAN,
                        text: 'PC running?'
                    },
                    {
                        opcode: 'getStatus',
                        blockType: Scratch.BlockType.REPORTER,
                        text: 'PC status'
                    }
                ],
                menus: {
                    keyMenu: {
                        acceptReporters: true,
                        items: [
                            'ENTER', 'ESC', 'SPACE', 'BACKSPACE',
                            'TAB', 'UP', 'DOWN', 'LEFT', 'RIGHT',
                            'F1', 'F2', 'F3', 'F4', 'F5',
                            'F6', 'F7', 'F8', 'F9', 'F10'
                        ]
                    }
                }
            };
        }

        async bootURL(args) {
            await boot(String(args.URL).trim());
        }

        async bootFreeDOS() {
            await boot(FREEDOS);
        }

        typeText(args) {
            if (!emulator) return;
            emulator.keyboard_send_text(String(args.TEXT));
        }

        pressKey(args) {
            if (!emulator) return;

            const key = String(args.KEY).toUpperCase();
            if (keys[key]) {
                emulator.keyboard_send_scancodes(keys[key]);
            } else {
                emulator.keyboard_send_text(key);
            }
        }

        async pausePC() {
            if (emulator) {
                await emulator.stop();
                setStatus('Paused');
            }
        }

        async resumePC() {
            if (emulator) {
                await emulator.run();
                setStatus('Running');
            }
        }

        rebootPC() {
            if (emulator) {
                emulator.restart();
                setStatus('Rebooting');
            }
        }

        async closePC() {
            if (emulator) {
                await emulator.destroy();
                emulator = null;
            }

            if (windowElement) {
                windowElement.remove();
                windowElement = null;
                screenElement = null;
            }

            setStatus('Stopped');
        }

        showPC() {
            createWindow();
            windowElement.style.display = 'flex';
        }

        hidePC() {
            if (windowElement) {
                windowElement.style.display = 'none';
            }
        }

        isRunning() {
            return !!emulator && emulator.is_running();
        }

        getStatus() {
            return status;
        }
    }

    Scratch.extensions.register(new V86Extension());

})(Scratch);
