'use strict';

/* global languages */

languages.get('en-ZZ').messages = (id, values = {}) => {
    const placeholders = Object.keys(values).map((name) => `{${name}}`);
    return placeholders.length ? `${id} (${placeholders.join(', ')})` : id;
};
