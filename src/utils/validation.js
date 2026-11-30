/**
 * Validation utilities for EJStream
 */

// Valid image extensions
const VALID_IMAGE_EXTENSIONS = ['jpg', 'jpeg', 'png', 'webp', 'svg', 'gif'];

/**
 * Validates if a string is a valid phone number
 * @param {string} phone - The phone to validate
 * @returns {boolean} - True if valid (7-15 digits, optional leading +)
 */
export const isValidPhone = (phone) => {
    if (!phone || typeof phone !== 'string') return false;
    const digits = phone.replace(/[\s()-]/g, '');
    return /^\+?\d{7,15}$/.test(digits);
};

/**
 * Validates a strict non-negative integer amount (no silent coercion like parseInt).
 * Mirrors the server-side strict parsing (functions recharges/admin).
 * @param {string|number} value - The amount to validate
 * @param {number} min - Inclusive minimum (default 1000 = money floor used by server)
 * @param {number} max - Inclusive maximum (default Number.MAX_SAFE_INTEGER)
 * @returns {boolean} - True if strict integer within [min, max]
 */
export const isValidStrictAmount = (value, min = 1000, max = Number.MAX_SAFE_INTEGER) => {
    const asString = typeof value === 'string' ? value.trim() : String(value);
    if (!/^\d+$/.test(asString)) return false;
    const parsed = Number(asString);
    return Number.isSafeInteger(parsed) && parsed >= min && parsed <= max;
};

/**
 * Validates if a string is a valid URL
 * @param {string} url - The URL to validate
 * @returns {boolean} - True if valid URL, false otherwise
 */
export const isValidUrl = (url) => {
    if (!url || typeof url !== 'string') return false;

    try {
        new URL(url);
        return true;
    } catch {
        return false;
    }
};

/**
 * Extracts file extension from a URL
 * @param {string} url - The URL to extract extension from
 * @returns {string|null} - The extension without dot, or null if not found
 */
export const getUrlExtension = (url) => {
    if (!url) return null;

    try {
        const urlObj = new URL(url);
        const pathname = urlObj.pathname;
        const match = pathname.match(/\.([^.]+)$/);
        return match ? match[1].toLowerCase() : null;
    } catch {
        return null;
    }
};

/**
 * Validates if a URL points to a valid image
 * @param {string} url - The URL to validate
 * @returns {object} - Object with isValid boolean and error message if invalid
 */
export const validateImageUrl = (url) => {
    if (!url || url.trim() === '') {
        return { isValid: true, error: '' }; // Empty is valid (optional field)
    }

    if (!isValidUrl(url)) {
        return { isValid: false, error: 'URL inválida' };
    }

    const extension = getUrlExtension(url);

    // If no extension found, allow it (some CDN URLs don't have extensions)
    if (!extension) {
        return { isValid: true, error: '', warning: 'No se detectó extensión de imagen' };
    }

    if (!VALID_IMAGE_EXTENSIONS.includes(extension)) {
        return {
            isValid: false,
            error: `Formato de imagen no válido. Use: ${VALID_IMAGE_EXTENSIONS.join(', ')}`
        };
    }

    return { isValid: true, error: '' };
};
