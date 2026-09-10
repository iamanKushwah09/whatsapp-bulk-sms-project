import { IWhatsAppProvider } from './IWhatsAppProvider';
import { Mode1Provider } from './Mode1Provider';
import { Mode2Provider } from './Mode2Provider';
import { Mode3Provider } from './Mode3Provider';
import { isModeAllowed } from '../services/phoneHome.service';

export class ModeRegistry {
  private static providers: Map<string, IWhatsAppProvider> = new Map<string, IWhatsAppProvider>([
    ['mode1', new Mode1Provider()],
    ['mode2', new Mode2Provider()],
    ['mode3', new Mode3Provider()]
  ]);

  public static get(modeKey: string): IWhatsAppProvider {
    const key = modeKey.toLowerCase();
    
    // Enforce license & global kill-switch check before returning provider
    if (!isModeAllowed(key)) {
      throw new Error(`Mode '${modeKey}' is either disabled globally or not permitted by license limits.`);
    }

    const provider = this.providers.get(key);
    if (!provider) {
      throw new Error(`WhatsApp Provider for mode '${modeKey}' is not registered.`);
    }

    return provider;
  }

  public static register(modeKey: string, provider: IWhatsAppProvider) {
    this.providers.set(modeKey.toLowerCase(), provider);
  }
}
