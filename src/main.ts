import Phaser from "phaser";
import "./style.css";

const API = import.meta.env.VITE_API_URL ?? "http://localhost:4000";;

const REELS = 5;
const ROWS = 5;
const BACKEND_GRID_IS_REEL_ROW = true;

type SymbolId =
    | "10" | "J" | "Q" | "K" | "A"
    | "helmet" | "star" | "trophy_mid"
    | "diamond" | "purple" | "trophy_high"
    | "scatter" | "W";

const SYMBOLS: SymbolId[] = [
    "10", "J", "Q", "K", "A",
    "helmet", "star", "trophy_mid",
    "diamond", "purple", "trophy_high",
    "scatter", "W",
];

type Grid = SymbolId[][];

type Payline = {
    id: string;
    coords: Array<{ reel: number; row: number }>;
};

type SlotConfig = {
    minBet: number;
    maxBet: number;
    defaultBet: number;
    startingBalance: number;
    paylines: Payline[];
    paytable: Record<SymbolId, number>;
};

type SpinResponse = {
    grid: Grid;
    bet: number;
    win: number;
    hits: Array<{
        lineId: string;
        symbol: SymbolId;
        count: number;
        payoutMult: number;
        hasWild?: boolean;
        positions: Array<{ reel: number; row: number }>;
    }>;

    scatterCount?: number;
    scatterWin?: number;

    jackpot?: { type: "mini" | "major" | "grand" } | null;
    jackpotWin?: number;
    jackpotPools?: { mini: number; major: number; grand: number };
};

function normalizeToRowCol(grid: Grid): SymbolId[][] {
    if (!BACKEND_GRID_IS_REEL_ROW) return grid;

    return Array.from({ length: ROWS }, (_, row) =>
        Array.from({ length: REELS }, (_, col) => grid[col][row])
    );
}

function cellKey(row: number, col: number) {
    return `${row},${col}`;
}

class SlotScene extends Phaser.Scene {

    preload() {
        this.load.image("mainBg", "/assets/bg/mainBG.png");
        this.load.image("scatterBg", "/assets/bg/scatterBG.png");

        this.load.image("mainFg", "/assets/fg/mainFG.png");
        this.load.image("scatterFg", "/assets/fg/scatterFG.png");

        this.load.image("menuPanelBg", "/assets/guide/guide.png");

        this.load.image("spinBtn", "/assets/btn/gameBtn/spinBtn.png");
        this.load.image("scatterBtn", "/assets/btn/gameBtn/scatterBtn.png");
        this.load.image("subBtn", "/assets/btn/gameBtn/subBtn.png");
        this.load.image("addBtn", "/assets/btn/gameBtn/addBtn.png");
        this.load.image("turboBtnOn", "/assets/btn/gameBtn/turboBtnOn.png");
        this.load.image("autoBtnOn", "/assets/btn/gameBtn/autoBtnOn.png");
        this.load.image("turboBtnOff", "/assets/btn/gameBtn/turboBtnOff.png");
        this.load.image("autoBtnOff", "/assets/btn/gameBtn/autoBtnOff.png");
        this.load.image("menuBtn", "/assets/btn/gameBtn/menuBtn.png");
        this.load.image("soundBtnOn", "/assets/btn/gameBtn/soundOn.png");
        this.load.image("soundBtnOff", "/assets/btn/gameBtn/soundOff.png");
        this.load.image("normalBtn", "/assets/btn/gameBtn/btn.png");

        this.load.image("reel_frame", "/assets/frame.png");

        this.load.image("sym_A", "/assets/symbols/low/lowA.png");
        this.load.image("sym_K", "/assets/symbols/low/lowK.png");
        this.load.image("sym_Q", "/assets/symbols/low/lowQ.png");
        this.load.image("sym_J", "/assets/symbols/low/lowJ.png");
        this.load.image("sym_10", "/assets/symbols/low/low10.png");
        this.load.image("sym_W", "/assets/symbols/wild.png");

        this.load.image("sym_helmet", "/assets/symbols/mid/helmetMid.png");
        this.load.image("sym_star", "/assets/symbols/mid/starMid.png");
        this.load.image("sym_trophy_mid", "/assets/symbols/mid/trophyMid.png");

        this.load.image("sym_diamond", "/assets/symbols/high/diamondHigh.png");
        this.load.image("sym_purple", "/assets/symbols/high/purpleHigh.png");
        this.load.image("sym_trophy_high", "/assets/symbols/high/trophyHigh.png");

        this.load.image("sym_scatter", "/assets/symbols/scatter.png");
    }

    private configData: SlotConfig | null = null;
    private bgSprite!: Phaser.GameObjects.Image;
    private fgSprite!: Phaser.GameObjects.Image;
    private spinBtnSprite!: Phaser.GameObjects.Image;

    private scatterActive = false;
    private symbolSprites: Phaser.GameObjects.Image[][] = [];

    private balanceLabel!: Phaser.GameObjects.Text;
    private balanceValue!: Phaser.GameObjects.Text;

    private betLabel!: Phaser.GameObjects.Text;
    private betValue!: Phaser.GameObjects.Text;

    private winLine!: Phaser.GameObjects.Text;
    private auto10Label!: Phaser.GameObjects.Text;
    private auto30Label!: Phaser.GameObjects.Text;
    private autoInfLabel!: Phaser.GameObjects.Text;
    private autoRemainingLabel!: Phaser.GameObjects.Text;

    private balance = 1000;
    private bet = 10;
    private spinning = false;

    private cellW = 0;
    private cellH = 0;
    private gapX = 0;
    private gapY = 0;

    private isTurbo = false;
    private isAuto = false;
    private autoRemaining: number | null = null;
    private autoMenu!: Phaser.GameObjects.Container;

    private turboBtnSprite!: Phaser.GameObjects.Image;
    private autoBtnSprite!: Phaser.GameObjects.Image;
    private menuBtnSprite!: Phaser.GameObjects.Image;
    private soundBtnSprite!: Phaser.GameObjects.Image;

    private menuPanel!: Phaser.GameObjects.Container;
    private soundOn = true;

    private paytableContainer!: Phaser.GameObjects.Container;
    private reelsContainer!: Phaser.GameObjects.Container;
    private paytableOpen = false;

    private demoForceScatterNext = false;
    private freeSpinsRemaining = 0;

    private reelFlickers: Array<Phaser.Time.TimerEvent | null> = Array.from({ length: REELS }, () => null);

    private makeSpriteButton(x: number, y: number, key: string, onClick: () => void, scale = 1) {
        const btn = this.add.image(x, y, key).setOrigin(0.5).setScale(scale);
        btn.setInteractive({ useHandCursor: true });

        btn.on("pointerdown", () => onClick());

        btn.on("pointerover", () => btn.setScale(scale * 1.03));
        btn.on("pointerout", () => btn.setScale(scale));

        btn.setDepth(200);

        return btn;
    }

    constructor() {
        super("slot");
    }

    async create() {
        await (document as any).fonts.load('22px "Jaro"');
        await (document as any).fonts.load('18px "Inter"');
        await (document as any).fonts.ready;

        this.cameras.main.setBackgroundColor("#0f172a");
        this.bgSprite = this.add.image(0, 0, "mainBg").setOrigin(0, 0);
        const bg = this.bgSprite;
        bg.setDepth(-100);
        bg.setDisplaySize(this.scale.width, this.scale.height);

        const yellow = "#FFD84D";
        const white = "#FFFFFF";

        const labelStyle: Phaser.Types.GameObjects.Text.TextStyle = {
            fontFamily: "Jaro, Arial",
            fontSize: "22px",
            color: yellow,
        };

        const valueStyle: Phaser.Types.GameObjects.Text.TextStyle = {
            fontFamily: "Jaro, Arial",
            fontSize: "26px",
            color: white,
        };

        const winStyle: Phaser.Types.GameObjects.Text.TextStyle = {
            fontFamily: "Jaro, Arial",
            fontSize: "36px",
            color: yellow,
        };

        this.balanceLabel = this.add.text(0, 0, "BALANCE:", labelStyle).setOrigin(0.5);
        this.balanceValue = this.add.text(0, 0, String(this.balance), valueStyle).setOrigin(0.5);

        this.betLabel = this.add.text(0, 0, "BET:", labelStyle).setOrigin(0.5);
        this.betValue = this.add.text(0, 0, String(this.bet), valueStyle).setOrigin(0.5);

        this.winLine = this.add.text(100, 100, "WIN: 0.00", winStyle).setOrigin(0.5);

        [this.balanceLabel, this.balanceValue, this.betLabel, this.betValue, this.winLine].forEach(t => t.setDepth(200));

        const labelOffsetY = -10;
        const valueOffsetY = 14;
        const innerPad = 6;

        const reelW = 720;
        const reelH = 420;
        const reelX = (this.scale.width - reelW) / 2;
        const reelY = 180;

        const panelAlpha = 0.75;
        const panelH = 64;

        const baseY = reelY + reelH + 75;
        const leftX = reelX + 400;

        const wBalance = 220;
        const wBet = 220;

        const gap = 0;

        const balancePanelW = Math.round(wBalance * 0.8);
        const balanceCX = leftX + wBalance / 2;
        const balanceCY = baseY;

        const balanceLeftX = balanceCX - balancePanelW / 2;

        const balancePanel = this.makeRoundedPanel(
            balanceCX,
            balanceCY,
            balancePanelW,
            panelH,
            14,
            0x000000,
            panelAlpha,
            190
        );

        this.balanceLabel.setOrigin(0, 0.5);
        this.balanceValue.setOrigin(0, 0.5);
        this.balanceLabel.setPosition(balanceLeftX + innerPad, balanceCY - 10);
        this.balanceValue.setPosition(balanceLeftX + innerPad, balanceCY + 14);

        const betPanelW = Math.round(wBet * 0.5);
        const betX = leftX + balancePanelW + gap;
        const betCX = betX + wBet / 2;
        const betCY = baseY;
        const betLeftX = betCX - betPanelW / 2;

        const betPanel = this.makeRoundedPanel(
            betCX,
            betCY,
            betPanelW,
            panelH,
            14,
            0x000000,
            panelAlpha,
            190
        );

        this.betLabel.setOrigin(0, 0.5);
        this.betValue.setOrigin(0, 0.5);
        this.betLabel.setPosition(betLeftX + innerPad, betCY - 10);
        this.betValue.setPosition(betLeftX + innerPad, betCY + 14);

        this.reelsContainer = this.add.container(reelX, reelY);
        const reelsContainer = this.reelsContainer;
        reelsContainer.setDepth(10);

        const reelsBg = this.add.rectangle(reelW / 2, reelH / 2, reelW, reelH, 0x5d636a, 1);
        reelsContainer.add(reelsBg);
        reelsBg.setDepth(-1);

        const frame = this.add.image(reelX + reelW / 2, (reelY + reelH / 2) - 10, "reel_frame").setOrigin(0.5);
        frame.setDepth(90);

        const framePad = 32;
        frame.setDisplaySize(reelW + framePad * 2, reelH + framePad * 3);

        const gameMidX = this.scale.width / 2;
        const frameMidY = frame.y;
        const winY = frameMidY - (frame.displayHeight / 2) + 40;
        this.winLine.setPosition(gameMidX, winY);

        // Mask so symbols don't draw outside reel window
        const maskGfx = this.make.graphics();
        maskGfx.fillStyle(0xffffff);
        maskGfx.fillRect(reelX, reelY, reelW, reelH);
        const mask = maskGfx.createGeometryMask();
        reelsContainer.setMask(mask);

        // Optional: debug border for reel window (remove later)
        const border = this.add.rectangle(reelX + reelW / 2, reelY + reelH / 2, reelW, reelH);
        border.setStrokeStyle(2, 0x334155);
        border.setDepth(11);

        const gapX = 0;
        const gapY = 0;

        const cellW = (reelW - gapX * (REELS - 1)) / REELS;
        const cellH = (reelH - gapY * (ROWS - 1)) / ROWS;

        this.gapX = gapX;
        this.gapY = gapY;
        this.cellW = cellW;
        this.cellH = cellH;

        for (let row = 0; row < ROWS; row++) {
            this.symbolSprites[row] = [];

            for (let col = 0; col < REELS; col++) {

                const x = col * (cellW + gapX) + cellW / 2;
                const y = row * (cellH + gapY) + cellH / 2;

                // default symbol sprite
                const sprite = this.add.image(x, y, "sym_A").setOrigin(0.5);

                // scale symbol to fit inside cell
                const pad = 0;
                const targetW = cellW - pad * 2;
                const targetH = cellH - pad * 2;
                //const scale = Math.min(targetW / sprite.width, targetH / sprite.height);
                //sprite.setScale(scale * 1.12);
                const scaleX = targetW / sprite.width;
                const scaleY = targetH / sprite.height;

                sprite.setScale(scaleX * 1.03, scaleY * 1.03);

                // IMPORTANT: add to reels container
                reelsContainer.add(sprite);

                // store references
                this.symbolSprites[row][col] = sprite;
            }
        }

        this.fgSprite = this.add.image(0, 0, "mainFg").setOrigin(0, 0);
        const fg = this.fgSprite;
        fg.setDepth(100);
        fg.setDisplaySize(this.scale.width, this.scale.height);

        this.spinBtnSprite = this.makeSpriteButton(1190, 440, "spinBtn", () => this.spin(), 0.75);

        this.makeSpriteButton(1200, 310, "subBtn", () => this.adjustBet(-1), 0.75);
        this.makeSpriteButton(1200, 570, "addBtn", () => this.adjustBet(+1), 0.75);

        this.turboBtnSprite = this.makeSpriteButton(1200, 180, "turboBtnOff", () => {
            this.isTurbo = !this.isTurbo;
            this.turboBtnSprite.setTexture(this.isTurbo ? "turboBtnOn" : "turboBtnOff");
        }, 0.75);

        this.autoBtnSprite = this.makeSpriteButton(1200, 700, "autoBtnOff", () => {
            if (this.isAuto) {
                this.stopAuto();
            } else {
                this.autoMenu.setVisible(!this.autoMenu.visible);
            }
        }, 0.75);

        const autoCountStyle: Phaser.Types.GameObjects.Text.TextStyle = {
            fontFamily: "Inter, Arial",
            fontSize: "18px",
            color: "#ffffff",
            stroke: "#000000",
            strokeThickness: 4
        };

        // Place text on top of the AUTO button
        this.autoRemainingLabel = this.add.text(this.autoBtnSprite.x, this.autoBtnSprite.y, "", autoCountStyle)
            .setOrigin(0.5)
            .setDepth(this.autoBtnSprite.depth + 1);

        this.autoRemainingLabel.setVisible(false);

        this.autoMenu = this.add.container(0, 0);
        this.autoMenu.setDepth(220);
        this.autoMenu.setVisible(false);

        // place near auto button
        this.autoMenu.setPosition(940, 700);

        // optional background panel (if you have it)
        if (this.textures.exists("autoMenuBg")) {
            const bg = this.add.image(0, 0, "autoMenuBg").setOrigin(0.5);
            this.autoMenu.add(bg);
        }

        // option buttons
        const b10 = this.add.image(-130, 0, "normalBtn").setOrigin(0.5).setScale(0.75).setInteractive({ useHandCursor: true });
        const b30 = this.add.image(0, 0, "normalBtn").setOrigin(0.5).setScale(0.75).setInteractive({ useHandCursor: true });
        const binf = this.add.image(130, 0, "normalBtn").setOrigin(0.5).setScale(0.75).setInteractive({ useHandCursor: true });

        this.autoMenu.add([b10, b30, binf]);

        [b10, b30, binf].forEach((btn) => {
            btn.on("pointerover", () => btn.setScale(0.77));
            btn.on("pointerout", () => btn.setScale(0.75));
        });

        b10.on("pointerdown", () => this.startAuto(10));
        b30.on("pointerdown", () => this.startAuto(30));
        binf.on("pointerdown", () => this.startAuto(null));

        const optTextStyle: Phaser.Types.GameObjects.Text.TextStyle = {
            fontFamily: "Inter, Arial",  // Inter if available, falls back safely
            fontSize: "22px",
            color: "#ffffff",
            stroke: "#000000",
            strokeThickness: 4
        };

        // Labels centered on each option sprite (same x/y as the button inside the container)
        this.auto10Label = this.add.text(b10.x, b10.y, "10", optTextStyle).setOrigin(0.5);
        this.auto30Label = this.add.text(b30.x, b30.y, "30", optTextStyle).setOrigin(0.5);
        this.autoInfLabel = this.add.text(binf.x, binf.y, "MAX", optTextStyle).setOrigin(0.5);

        // Add labels into the menu container so they move/hide together
        this.autoMenu.add([this.auto10Label, this.auto30Label, this.autoInfLabel]);

        this.menuPanel = this.add.container(0, 0);
        this.menuPanel.setDepth(230);
        this.menuPanel.setVisible(false);

        // Optional background sprite (scaled to game size, centered)
        let menuBg: Phaser.GameObjects.Image | null = null;

        if (this.textures.exists("menuPanelBg")) {
            menuBg = this.add.image(0, 0, "menuPanelBg").setOrigin(0.5);

            // Scale relative to game size (like a modal overlay panel)
            const targetW = this.scale.width * 0.55;   // tweak 0.45..0.75
            const targetH = this.scale.height * 0.55;  // tweak 0.35..0.70

            menuBg.setDisplaySize(targetW, targetH);

            this.menuPanel.add(menuBg);
        }

        // Center the container in the game
        this.menuPanel.setPosition(this.scale.width / 2, this.scale.height / 2);

        // Keep it centered/resized on window resize
        this.scale.on("resize", (gameSize: Phaser.Structs.Size) => {
            this.menuPanel.setPosition(gameSize.width / 2, gameSize.height / 2);

            if (menuBg) {
                const targetW = gameSize.width * 0.55;
                const targetH = gameSize.height * 0.55;
                menuBg.setDisplaySize(targetW, targetH);
            }
        });

        // Click anywhere else closes it (your existing logic)
        this.input.on("pointerdown", (p: Phaser.Input.Pointer, objs: any[]) => {
            if (!objs || objs.length === 0) {
                this.menuPanel.setVisible(false);
                if (!this.isAuto) this.autoMenu.setVisible(false);
            }
        });

        this.menuBtnSprite = this.makeSpriteButton(1200, 70, "menuBtn", () => {
            this.menuPanel.setVisible(!this.menuPanel.visible);

            if (this.autoMenu?.visible) this.autoMenu.setVisible(false);
        }, 0.75);

        this.soundBtnSprite = this.makeSpriteButton(1100, 70, "soundBtnOn", () => {
            this.soundOn = !this.soundOn;

            this.soundBtnSprite.setTexture(this.soundOn ? "soundBtnOn" : "soundBtnOff");

            this.sound.mute = !this.soundOn;
        }, 0.75);

        this.scale.on("resize", (gameSize: Phaser.Structs.Size) => {
            bg.setDisplaySize(gameSize.width, gameSize.height);
            fg.setDisplaySize(gameSize.width, gameSize.height);

            const newReelX = (gameSize.width - reelW) / 2;

            reelsContainer.setPosition(newReelX, reelY);
            border.setPosition(newReelX + reelW / 2, reelY + reelH / 2);

            frame.setPosition(newReelX + reelW / 2, (reelY + reelH / 2) - 10);
            frame.setDisplaySize(reelW + framePad * 2, reelH + framePad * 3);

            const gameMidX = gameSize.width / 2;
            const frameMidY = frame.y;
            const winY = frameMidY - (frame.displayHeight / 2) + 40;
            this.winLine.setPosition(gameMidX, winY);

            // update mask rect too (IMPORTANT!)
            maskGfx.clear();
            maskGfx.fillStyle(0xffffff);
            maskGfx.fillRect(newReelX, reelY, reelW, reelH);
        });

        // Paytable modal container (hidden initially)
        this.buildPaytableModal();

        // Initial grid
        this.setGrid(
            normalizeToRowCol([
                ["A", "K", "Q", "J", "10"],
                ["J", "10", "W", "A", "K"],
                ["Q", "J", "10", "W", "A"],
                ["K", "Q", "J", "10", "W"],
                ["10", "A", "K", "Q", "J"]
            ])
        );

        this.loadConfig();
    }

    // CONFIG + PAYTABLE

    private async loadConfig() {
        try {
            const resp = await fetch(`${API}/config?t=${Date.now()}`);
            const data = (await resp.json()) as SlotConfig;
            this.configData = data;

            this.balance = data.startingBalance;
            this.bet = data.defaultBet;

            this.balanceValue.setText(this.fmt2(this.balance));
            this.betValue.setText(this.fmt2(this.bet));

            this.rebuildPaytableContent();
        } catch (e) {
            console.error(e);
            this.flashMessage("Failed to load /config (is backend running?)", true);
        }
    }

    private buildPaytableModal() {
        const w = 380;
        const h = 460;
        const cx = 210;
        const cy = 320;

        const dim = this.add.rectangle(cx, cy, 420, 640, 0x000000, 0.55).setVisible(false);
        dim.setInteractive().on("pointerdown", () => this.togglePaytable(false));

        const panel = this.add.rectangle(cx, cy, w, h, 0x0b1220, 1);
        panel.setStrokeStyle(2, 0x334155);

        const title = this.add.text(cx - w / 2 + 16, cy - h / 2 + 14, "Paytable", {
            fontSize: "20px",
            color: "#e2e8f0"
        });

        const closeBtn = this.makeButton(cx + w / 2 - 90, cy - h / 2 + 10, 74, 34, "CLOSE", () =>
            this.togglePaytable(false)
        );

        const content = this.add.container(cx - w / 2 + 16, cy - h / 2 + 56);

        this.paytableContainer = this.add.container(0, 0, [dim, panel, title, closeBtn.r, closeBtn.t, content]);
        this.paytableContainer.setDepth(100).setVisible(false);

        // Store content container in a data slot for easy rebuilding
        this.paytableContainer.setData("content", content);
        this.paytableContainer.setData("dim", dim);
    }

    private rebuildPaytableContent() {
        const content = this.paytableContainer?.getData("content") as Phaser.GameObjects.Container | undefined;
        if (!content) {
            console.warn("Paytable content container missing. Did buildPaytableModal() run?");
            return;
        }

        content.removeAll(true);

        if (!this.configData) {
            content.add(this.add.text(0, 0, "Loading…", { fontSize: "16px", color: "#94a3b8" }));
            return;
        }

        const cfg = this.configData;

        // Paytable (left)
        content.add(this.add.text(0, 0, "3-of-a-kind payouts", { fontSize: "16px", color: "#e2e8f0" }));

        const entries = Object.entries(cfg.paytable) as Array<[string, number]>;
        entries.sort((a, b) => b[1] - a[1]);

        let y = 28;
        for (const [sym, mult] of entries) {
            const row = this.add.rectangle(0 + 160 / 2, y + 14, 160, 28, 0xffffff, 1).setOrigin(0.5);
            row.setFillStyle(0xffffff, 1);
            row.setStrokeStyle(1, 0xe2e8f0);

            const left = this.add.text(10, y + 6, `${sym} x3`, { fontSize: "16px", color: "#0f172a" });
            const right = this.add.text(92, y + 6, `${mult}x bet`, { fontSize: "16px", color: "#0f172a" });

            content.add(row);
            content.add(left);
            content.add(right);

            y += 34;
        }

        // Lines (right)
        const linesX = 190;
        content.add(this.add.text(linesX, 0, "Paylines", { fontSize: "16px", color: "#e2e8f0" }));

        let ly = 28;
        for (const line of cfg.paylines) {
            const coords = line.coords.map((c) => `(${c.reel + 1},${c.row + 1})`).join(" ");
            const t = this.add.text(linesX, ly, `${line.id}: ${coords}`, { fontSize: "12px", color: "#94a3b8" });
            content.add(t);
            ly += 18;
        }

        content.add(
            this.add.text(0, 330, "Tip: reels stop left->right with a stagger.\nWins pulse-highlight on hit cells.", {
                fontSize: "12px",
                color: "#94a3b8"
            })
        );
    }

    private togglePaytable(open: boolean) {
        this.paytableOpen = open;
        this.paytableContainer.setVisible(open);
        const dim = this.paytableContainer.getData("dim") as Phaser.GameObjects.Rectangle;
        dim.setVisible(open);
    }

    private makeRoundedPanel(x: number, y: number, w: number, h: number, radius: number, fillColor: number, fillAlpha: number, depth: number) {
        const g = this.add.graphics();
        g.fillStyle(fillColor, fillAlpha);
        g.fillRoundedRect(x - w / 2, y - h / 2, w, h, radius);
        g.setDepth(depth);
        return g;
    }

    // UI HELPERS

    private makeButton(x: number, y: number, w: number, h: number, label: string, onClick: () => void) {
        const r = this.add.rectangle(x + w / 2, y + h / 2, w, h, 0xffffff, 1).setOrigin(0.5);
        r.setStrokeStyle(1, 0xe2e8f0);

        const t = this.add.text(x + w / 2, y + h / 2, label, { fontSize: "16px", color: "#0f172a" }).setOrigin(0.5);

        r.setInteractive({ useHandCursor: true })
            .on("pointerover", () => r.setFillStyle(0xf1f5f9, 1))
            .on("pointerout", () => r.setFillStyle(0xffffff, 1))
            .on("pointerdown", () => onClick());

        return { r, t };
    }

    private flashMessage(msg: string, isError = false) {
        const t = this.add.text(24, 88, msg, { fontSize: "16px", color: isError ? "#fca5a5" : "#a7f3d0" });
        this.time.delayedCall(1200, () => t.destroy());
    }

    private adjustBet(delta: number) {
        if (this.spinning) return;
        const min = this.configData?.minBet ?? 1;
        const max = this.configData?.maxBet ?? 500;

        this.bet = Phaser.Math.Clamp(this.bet + delta, min, max);
        this.betValue.setText(this.fmt2(this.bet));
    }

    // GRID + HIGHLIGHTS

    private clearHighlights() {
        for (let row = 0; row < ROWS; row++) {
            for (let col = 0; col < REELS; col++) {
                const spr = this.symbolSprites[row][col];
                spr.clearTint();
                spr.setAlpha(1);
                spr.setScale(spr.scale);
            }
        }
    }

    private highlightWinningCells(winning: Set<string>) {
        winning.forEach((k) => {
            const [rowStr, colStr] = k.split(",");
            const row = Number(rowStr);
            const col = Number(colStr);

            const spr = this.symbolSprites[row]?.[col];
            if (!spr) return;

            //spr.setTint(0xfff1a6); //#ADD8E6#25F5FC
            spr.setTint(0xB6FBFE);

            this.tweens.add({
                targets: spr,
                scale: spr.scale * 1.08,
                duration: 120,
                yoyo: true,
                repeat: 2
            });
        });
    }

    private setGrid(rowColGrid: SymbolId[][]) {
        const gapX = 0;
        const gapY = 0;

        const cellW = (720 - gapX * (REELS - 1)) / REELS;
        const cellH = (420 - gapY * (ROWS - 1)) / ROWS;

        const pad = 0;
        const targetW = cellW - pad * 2;
        const targetH = cellH - pad * 2;

        for (let row = 0; row < ROWS; row++) {
            for (let col = 0; col < REELS; col++) {
                const sprite = this.symbolSprites[row][col];
                const s = rowColGrid[row][col];

                sprite.setTexture(`sym_${s}`);

                // recalc scale after texture change
                const scaleX = targetW / sprite.width;
                const scaleY = targetH / sprite.height;

                sprite.setScale(scaleX * 1.03, scaleY * 1.03);
            }
        }
    }

    private updateToggleButtonVisual(btn: Phaser.GameObjects.Image, isOn: boolean) {
        if (isOn) {
            btn.setAlpha(1);
            btn.clearTint();

            // subtle "ON" glow via tint + quick pulse
            btn.setTint(0xb7ffcc);

            this.tweens.add({
                targets: btn,
                scale: btn.scale * 1.05,
                duration: 90,
                yoyo: true
            });
        } else {
            btn.setAlpha(0.6);
            btn.clearTint();
        }
    }

    private startAuto(count: number | null) {
        this.autoMenu.setVisible(false);

        this.isAuto = true;
        this.autoRemaining = count;

        this.autoRemainingLabel.setVisible(true);
        this.autoRemainingLabel.setText(count === null ? "MAX" : String(count));

        this.autoBtnSprite.setTexture("autoBtnOn");

        // start immediately
        if (!this.spinning) this.spin();
    }

    private stopAuto() {
        this.isAuto = false;
        this.autoRemaining = null;

        this.autoMenu.setVisible(false);
        this.autoBtnSprite.setTexture("autoBtnOff");

        this.autoRemainingLabel.setVisible(false);
        this.autoRemainingLabel.setText("");
    }

    private setScatterActive(active: boolean) {
        if (this.scatterActive === active) return;
        this.scatterActive = active;

        // swap BG
        this.bgSprite.setTexture(active ? "scatterBg" : "mainBg");
        this.bgSprite.setDisplaySize(this.scale.width, this.scale.height);


        this.fgSprite.setTexture(active ? "scatterFg" : "mainFg");
        this.fgSprite.setDisplaySize(this.scale.width, this.scale.height);

        // swap SPIN button
        this.spinBtnSprite.setTexture(active ? "scatterBtn" : "spinBtn");
    }

    //SPIN (staggered reels + win highlight)

    private async animateReelDown(col: number, finalColSymbols: SymbolId[], durationMs: number) {
        const sprites = this.symbolSprites.map((rowArr) => rowArr[col]);
        const startYs = sprites.map((s) => s.y);

        const step = this.cellH + this.gapY;
        const speed = step / 120;

        let running = true;

        // texture cycling while moving
        const cycle = this.time.addEvent({
            delay: this.isTurbo ? 40 : 70,
            loop: true,
            callback: () => {
                for (let row = 0; row < ROWS; row++) {
                    const s = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
                    const spr = sprites[row];
                    spr.setTexture(`sym_${s}`);
                    const targetW = this.cellW;
                    const targetH = this.cellH;
                    spr.setScale((targetW / spr.width) * 1.03, (targetH / spr.height) * 1.03);
                }
            }
        });

        // Move each sprite down; when it passes bottom, wrap to top
        const tick = this.time.addEvent({
            delay: 16,
            loop: true,
            callback: () => {
                for (let row = 0; row < ROWS; row++) {
                    const spr = sprites[row];
                    spr.y += speed * 16 * (this.isTurbo ? 2.2 : 1.0);

                    const bottomLimit = startYs[ROWS - 1] + step / 2;
                    const topLimit = startYs[0] - step / 2;

                    if (spr.y > bottomLimit) {
                        spr.y = topLimit;
                    }
                }
            }
        });

        // wait duration, then stop + set final symbols and snap positions
        await new Promise<void>((resolve) => {
            this.time.delayedCall(durationMs, () => {
                running = false;
                cycle.remove(false);
                tick.remove(false);

                // snap back to exact grid y’s + apply final symbols
                for (let row = 0; row < ROWS; row++) {
                    const spr = sprites[row];
                    spr.y = startYs[row];
                    const finalSym = finalColSymbols[row];
                    spr.setTexture(`sym_${finalSym}`);

                    const targetW = this.cellW;
                    const targetH = this.cellH;
                    spr.setScale((targetW / spr.width) * 1.03, (targetH / spr.height) * 1.03);
                }

                resolve();
            });
        });
    }

    private fmt2(n: number) {
        return n.toFixed(2);
    }

    private startReelFlickers() {
        for (let col = 0; col < REELS; col++) {
            this.reelFlickers[col]?.remove(false);
            this.reelFlickers[col] = this.time.addEvent({
                delay: 50,
                loop: true,
                callback: () => {
                    for (let row = 0; row < ROWS; row++) {
                        const s = SYMBOLS[Math.floor(Math.random() * SYMBOLS.length)];
                        this.symbolSprites[row][col].setTexture(`sym_${s}`);

                        const sprite = this.symbolSprites[row][col];
                        sprite.setTexture(`sym_${s}`);

                        const scaleX = (720 / REELS) / sprite.width;
                        const scaleY = (420 / ROWS) / sprite.height;

                        sprite.setScale(scaleX * 1.03, scaleY * 1.03);
                    }
                }
            });
        }
    }

    private stopReelFlicker(col: number) {
        this.reelFlickers[col]?.remove(false);
        this.reelFlickers[col] = null;
    }

    private getSpinUrl() {
        // During feature spins -> always normal spin
        if (this.freeSpinsRemaining > 0) return `${API}/spin`;

        // Force scatter only ONCE when requested
        if (this.demoForceScatterNext) return `${API}/spin?scatter=5`;

        return `${API}/spin`;
    }

    private async spin() {
        if (this.spinning) return;
        if (this.paytableOpen) return;

        const min = this.configData?.minBet ?? 1;
        const max = this.configData?.maxBet ?? 500;
        if (this.bet < min || this.bet > max) {
            this.flashMessage(`Bet must be ${min}–${max}`, true);
            return;
        }

        const isFreeSpin = this.freeSpinsRemaining > 0;

        // Only block balance check if NOT a free spin
        if (!isFreeSpin && this.balance < this.bet) {
            this.flashMessage("Not enough balance", true);
            return;
        }

        this.spinning = true;
        this.clearHighlights();

        // WIN line initial text (show free spins if active)
        if (isFreeSpin) {
            this.winLine.setText(`FREE SPINS: ${this.freeSpinsRemaining}`);
        } else {
            this.winLine.setText(`WIN: 0.00`);
        }

        // Deduct bet only if NOT free spin
        if (!isFreeSpin) {
            this.balance -= this.bet;
            this.balanceValue.setText(this.fmt2(this.balance));
        }

        try {
            // --- Decide endpoint: force scatter ONCE if requested, otherwise normal ---
            const url =
                (this.freeSpinsRemaining > 0)
                    ? `${API}/spin` // feature spins always normal
                    : (this.demoForceScatterNext ? `${API}/spin?scatter=5` : `${API}/spin`);

            const resp = await fetch(url, {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ bet: this.bet })
            });

            const data = (await resp.json()) as SpinResponse;

            if (this.demoForceScatterNext) this.demoForceScatterNext = false;

            const scatterActiveNow = (data.scatterCount ?? 0) >= 3 || (data.scatterWin ?? 0) > 0;
            const featureActive = (this.freeSpinsRemaining > 0) || scatterActiveNow;
            this.setScatterActive(featureActive);

            const rowCol = normalizeToRowCol(data.grid);

            const finalCols: SymbolId[][] = Array.from({ length: REELS }, (_, col) =>
                Array.from({ length: ROWS }, (_, row) => rowCol[row][col])
            );

            const baseSpin = 450; // you already want it fast even non-turbo
            const stopStagger = this.isTurbo ? 0 : 140;

            const reelPromises = Array.from({ length: REELS }, (_, col) => {
                const duration = baseSpin + col * stopStagger;
                return this.animateReelDown(col, finalCols[col], duration);
            });

            await Promise.all(reelPromises);

            this.balance += data.win;
            this.balanceValue.setText(this.fmt2(this.balance));

            if (scatterActiveNow && this.freeSpinsRemaining === 0) {
                this.freeSpinsRemaining = 10;
            }
            this.setScatterActive(this.freeSpinsRemaining > 0);

            if (this.freeSpinsRemaining > 0 && isFreeSpin) {
                this.freeSpinsRemaining -= 1;
            }

            if (this.freeSpinsRemaining <= 0) {
                this.setScatterActive(false);
            }

            if (this.freeSpinsRemaining > 0) {
                this.winLine.setText(`WIN: ${this.fmt2(data.win)} | FREE: ${this.freeSpinsRemaining}`);
            } else {
                this.winLine.setText(`WIN: ${this.fmt2(data.win)}`);
            }

            const winningCells = new Set<string>();
            for (const hit of data.hits) {
                for (const p of hit.positions) winningCells.add(cellKey(p.row, p.reel));
            }
            this.highlightWinningCells(winningCells);

            this.spinning = false;

            if (this.isAuto) {
                if (this.freeSpinsRemaining <= 0 && this.balance < this.bet) {
                    this.stopAuto();
                    return;
                }

                if (this.autoRemaining !== null) {
                    this.autoRemaining -= 1;
                    this.autoRemainingLabel.setText(String(this.autoRemaining));
                    if (this.autoRemaining <= 0) {
                        this.stopAuto();
                        return;
                    }
                } else {
                    this.autoRemainingLabel.setText("MAX");
                }

                const delayMs = data.win > 0 ? 750 : 250;
                this.time.delayedCall(delayMs, () => {
                    if (this.isAuto && !this.spinning) this.spin();
                });
            }
        } catch (e) {
            console.error(e);

            if (!isFreeSpin) {
                this.balance += this.bet;
                this.balanceValue.setText(this.fmt2(this.balance));
            }

            this.flashMessage("Spin failed (is backend running?)", true);
            this.spinning = false;
            this.stopAuto();
        }
    }
}

//    private async spin() {
//        if (this.spinning) return;
//        if (this.paytableOpen) return;

//        const min = this.configData?.minBet ?? 1;
//        const max = this.configData?.maxBet ?? 500;
//        if (this.bet < min || this.bet > max) {
//            this.flashMessage(`Bet must be ${min}–${max}`, true);
//            return;
//        }

//        if (this.balance < this.bet) {
//            this.flashMessage("Not enough balance", true);
//            return;
//        }

//        this.spinning = true;
//        this.clearHighlights();
//        this.winLine.setText(`WIN: 0.00`);

//        this.balance -= this.bet;
//        this.balanceValue.setText(this.fmt2(this.balance));

//        try {
//            const resp = await fetch(`${API}/spin?scatter=5`, {
//                method: "POST",
//                headers: { "Content-Type": "application/json" },
//                body: JSON.stringify({ bet: this.bet })
//            });

//            const data = (await resp.json()) as SpinResponse;

//            const scatterActiveNow = (data.scatterCount ?? 0) >= 3 || (data.scatterWin ?? 0) > 0;
//            this.setScatterActive(scatterActiveNow);

//            const rowCol = normalizeToRowCol(data.grid);

//            const finalCols: SymbolId[][] = Array.from({ length: REELS }, (_, col) =>
//                Array.from({ length: ROWS }, (_, row) => rowCol[row][col])
//            );

//            const baseSpin = this.isTurbo ? 450 : 450;
//            const stopStagger = this.isTurbo ? 0 : 140;

//            const reelPromises = Array.from({ length: REELS }, (_, col) => {
//                const duration = baseSpin + col * stopStagger;
//                return this.animateReelDown(col, finalCols[col], duration);
//            });

//            await Promise.all(reelPromises);

//            this.balance += data.win;
//            this.balanceValue.setText(this.fmt2(this.balance));

//            let extra = "";
//            if (data.scatterWin && data.scatterWin > 0) extra += ` | Scatter: ${data.scatterWin}`;
//            if (data.jackpotWin && data.jackpotWin > 0) extra += ` | JACKPOT ${data.jackpot?.type?.toUpperCase()}: ${data.jackpotWin}`;
//            this.winLine.setText(`WIN: ${this.fmt2(data.win)}`);

//            const winningCells = new Set<string>();
//            for (const hit of data.hits) {
//                for (const p of hit.positions) winningCells.add(cellKey(p.row, p.reel));
//            }
//            this.highlightWinningCells(winningCells);

//            this.spinning = false;

//            if (this.isAuto) {
//                if (this.autoRemaining !== null) {
//                    this.autoRemaining -= 1;
//                    this.autoRemainingLabel.setText(String(this.autoRemaining));
//                    if (this.autoRemaining <= 0) {
//                        this.stopAuto();
//                        return;
//                    }
//                } else {
//                    this.autoRemainingLabel.setText("MAX");
//                }

//                if (this.balance < this.bet) {
//                    this.stopAuto();
//                    return;
//                }
//                const delayMs = data.win > 0 ? 750 : 250;
//                this.time.delayedCall(delayMs, () => {
//                    if (this.isAuto && !this.spinning) this.spin();
//                });
//            }
//        } catch (e) {
//            console.error(e);

//            for (let col = 0; col < REELS; col++) this.stopReelFlicker(col);

//            this.balance += this.bet;
//            this.balanceValue.setText(this.fmt2(this.balance));

//            this.flashMessage("Spin failed (is backend running?)", true);
//            this.spinning = false;
//            this.stopAuto();
//        }
//    }
//}

new Phaser.Game({
    type: Phaser.AUTO,
    parent: "app",
    width: 1280,
    height: 780,
    scene: [SlotScene]
});