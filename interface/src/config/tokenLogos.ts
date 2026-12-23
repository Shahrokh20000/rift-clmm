// ============================================================================
// tokenLogos.ts — Unified Official Token & Network Logo Registry
// ============================================================================

const LOGO_MAP: Record<string, string> = {
    qms: "/token-logo/qms.svg",
    wqms: "/token-logo/wqms.svg",
    usdc: "/token-logo/usdc.svg",
    usdt: "/token-logo/usdt.svg",
    weth: "/token-logo/weth.svg",
    eth: "/token-logo/weth.svg",
    wbtc: "/token-logo/wbtc.svg",
    btc: "/token-logo/wbtc.svg",
    gmic: "/token-logo/gmic.png",
    rft: "/token-logo/rift.png",
    rift: "/token-logo/rift.png",
    susdc: "/token-logo/susdc.png",
    size: "/token-logo/size.png",
    wsize: "/token-logo/size.png",
};

export const getTokenLogoUrl = (symbol: string): string | null => {
    const key = (symbol || "").trim().toLowerCase();
    return LOGO_MAP[key] || null;
};

export const escapeAttr = (str: string): string =>
    (str || "")
        .replace(/&/g, "&amp;")
        .replace(/</g, "&lt;")
        .replace(/>/g, "&gt;")
        .replace(/"/g, "&quot;")
        .replace(/'/g, "&#39;");

export const renderTokenLogoHtml = (
    symbol: string,
    extraClass = "token-logo-img",
): string => {
    const safeSym = escapeAttr((symbol || "?").trim());
    const fallbackChar = escapeAttr(
        (symbol || "?").trim().charAt(0).toUpperCase(),
    );
    const url = getTokenLogoUrl(symbol);
    if (url) {
        return `<img src="${url}" alt="${safeSym}" class="${extraClass}" onerror="this.style.display='none';if(this.nextElementSibling)this.nextElementSibling.style.display='flex';" /><span class="token-fallback-char" style="display:none">${fallbackChar}</span>`;
    }
    return `<span class="token-fallback-char">${fallbackChar}</span>`;
};
