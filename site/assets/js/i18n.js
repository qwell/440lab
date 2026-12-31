'use strict';

const DEFAULT_LANGUAGE = 'en-US';
const languages = new Map();
let translations = {};
const defaultPluralRules = new Intl.PluralRules(DEFAULT_LANGUAGE);
let pluralRules = defaultPluralRules;

// Classic language scripts also work from file://.
// The native name is always written in the language itself.
function registerLanguage(language, nativeName, messages, manifest = null) {
    languages.set(language, { nativeName, messages, manifest });
}

function getTranslation(id, values) {
    if (typeof translations === 'function') {
        return translations(id, values);
    }
    return Object.hasOwn(translations, id) ? translations[id] : undefined;
}

function t(id, values = {}, fallback = id) {
    if (typeof values === 'string') {
        fallback = values;
        values = {};
    }

    const translation = getTranslation(id, values);
    let message = translation ?? fallback;
    if (typeof message !== 'string') {
        const rules =
            translation === undefined ? defaultPluralRules : pluralRules;
        const form =
            values.count === 0 && Object.hasOwn(message, 'zero')
                ? 'zero'
                : rules.select(values.count);
        message = message[form] ?? message.other;
    }
    return message.replace(/\{(\w+)\}/gu, (placeholder, name) =>
        Object.hasOwn(values, name) ? String(values[name]) : placeholder
    );
}

function translateElement(element) {
    const id = element.dataset.i18n;
    const args = Object.fromEntries(
        [...element.children].map((child) => [child.dataset.i18nArg, child])
    );
    const message = getTranslation(id, args);
    if (message === undefined) {
        return;
    }

    if (!element.children.length) {
        element.textContent = message;
        return;
    }

    const parts = message.split(/\{(\w+)\}/gu);
    for (let index = 1; index < parts.length; index += 2) {
        const name = parts[index];
        if (!Object.hasOwn(args, name)) {
            return;
        }
        parts[index] = args[name];
        delete args[name];
    }
    if (!Object.keys(args).length) {
        element.replaceChildren(...parts);
    }
}

function translateAttribute(attribute, name = attribute) {
    const key = `data-i18n-${name}`;
    for (const element of document.querySelectorAll(`[${key}]`)) {
        const id = element.getAttribute(key);
        element.setAttribute(attribute, t(id, element.getAttribute(attribute)));
    }
}

function translateMetadata(language, manifest) {
    document.querySelector('meta[name="language"]').content = language;
    document.querySelector('meta[property="og:locale"]').content =
        language.replaceAll('-', '_');
    if (manifest) {
        document.querySelector('link[rel="manifest"]').href = manifest;
    }
}

function initializeLanguageSelector() {
    const select = document.getElementById('global-language');
    const saved = engine.loadSettings().global?.language;
    const supported = (code) =>
        code === DEFAULT_LANGUAGE || languages.has(code);
    const language = supported(saved)
        ? saved
        : (navigator.languages.find(
              (code) => code !== 'en-ZZ' && supported(code)
          ) ?? DEFAULT_LANGUAGE);
    for (const [code, { nativeName }] of languages) {
        const option = new Option(nativeName, code);
        option.lang = code;
        select.add(option);
    }
    select.value = language;
    select.parentElement.hidden = false;
    // Only persist an explicit choice. Otherwise follow the browser on each load.
    if (supported(saved)) {
        select.dataset.setting = 'global-language';
    }
    select.addEventListener('change', () => {
        select.dataset.setting = 'global-language';
        saveCurrentSettings();
        window.location.reload();
    });
    return language;
}

async function initializeLanguage() {
    registerLanguage(
        'zh-CN',
        '简体中文',
        null,
        'assets/i18n/zh-CN.webmanifest'
    );
    if (new URLSearchParams(window.location.search).get('dev') === 'true') {
        registerLanguage('en-ZZ', 'Translation IDs', null);
    }

    const language = initializeLanguageSelector();
    const locale = languages.get(language);
    if (!locale) {
        return;
    }
    if (!locale.messages) {
        try {
            await loadScript(`assets/i18n/${language}.js`);
        } catch (error) {
            console.warn(error);
            document.getElementById('global-language').value = DEFAULT_LANGUAGE;
            return;
        }
    }
    document.documentElement.lang = language;
    translations = locale.messages;
    pluralRules = new Intl.PluralRules(language);
    for (const element of document.querySelectorAll('[data-i18n]')) {
        translateElement(element);
    }
    translateAttribute('title');
    translateAttribute('aria-label');
    translateAttribute('label');
    translateAttribute('data-unit', 'unit');
    translateAttribute('content');
    translateMetadata(language, locale.manifest);
}
