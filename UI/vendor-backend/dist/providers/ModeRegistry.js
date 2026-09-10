"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.ModeRegistry = void 0;
const Mode1Provider_1 = require("./Mode1Provider");
const Mode2Provider_1 = require("./Mode2Provider");
const Mode3Provider_1 = require("./Mode3Provider");
const phoneHome_service_1 = require("../services/phoneHome.service");
class ModeRegistry {
    static providers = new Map([
        ['mode1', new Mode1Provider_1.Mode1Provider()],
        ['mode2', new Mode2Provider_1.Mode2Provider()],
        ['mode3', new Mode3Provider_1.Mode3Provider()]
    ]);
    static get(modeKey) {
        const key = modeKey.toLowerCase();
        // Enforce license & global kill-switch check before returning provider
        if (!(0, phoneHome_service_1.isModeAllowed)(key)) {
            throw new Error(`Mode '${modeKey}' is either disabled globally or not permitted by license limits.`);
        }
        const provider = this.providers.get(key);
        if (!provider) {
            throw new Error(`WhatsApp Provider for mode '${modeKey}' is not registered.`);
        }
        return provider;
    }
    static register(modeKey, provider) {
        this.providers.set(modeKey.toLowerCase(), provider);
    }
}
exports.ModeRegistry = ModeRegistry;
