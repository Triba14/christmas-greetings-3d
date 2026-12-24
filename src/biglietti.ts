/**
 * ============================================================================
 *  BIGLIETTI DI NATALE — Configurazione e Dediche
 * ============================================================================
 *  Modifica liberamente questo file per personalizzare nomi, saluti, dediche,
 *  firma e P.S. della tua famiglia.
 *
 *  Suggerimento:
 *  - Usa "\n\n" dentro `messaggio` per andare a capo con un nuovo paragrafo.
 *  - `id` deve essere unico, senza spazi né accenti (es. "mamma", "zio-marco").
 *    Serve anche per aprire direttamente un biglietto tramite link:
 *    es. https://tuosito.it/?per=mamma
 *  - `simbolo`: "stella" | "pino" | "fiocco" | "luna"
 *  - `sigillo`: "bordeaux" | "oro" | "bosco"
 * ============================================================================
 */

export type SimboloOrnamento = "stella" | "pino" | "fiocco" | "luna";
export type ColoreSigillo = "bordeaux" | "oro" | "bosco";

export interface BigliettoFamiglia {
  id: string;
  nome: string;
  iniziale: string;
  simbolo: SimboloOrnamento;
  sigillo: ColoreSigillo;
  saluto: string;
  messaggio: string;
  ps?: string;
}

export interface NataleConfig {
  titolo: string;
  sottotitolo: string;
  data: string;
  firma: string;
  suoniAttiviDefault: boolean;
  BIGLIETTI: BigliettoFamiglia[];
}

export const NATALE_CONFIG: NataleConfig = {
  titolo: "Sotto l'Albero",
  sottotitolo: "Ruota l'albero e tocca il tuo nome",
  data: "Vigilia di Natale · 2026",

  // Sostituisci con il tuo nome (comparirà in calligrafia in fondo ai biglietti)
  firma: "Con affetto, Matteo",

  // Suoni soffusi (fruscio della carta e arpeggio celesta) attivi di default
  suoniAttiviDefault: true,

  BIGLIETTI: [
    {
      id: "mamma",
      nome: "Mamma",
      iniziale: "M",
      simbolo: "stella",
      sigillo: "bordeaux",
      saluto: "Cara Mamma,",
      messaggio:
        "Anche quest'anno hai trasformato ogni giorno normale in qualcosa che sa di casa, con quella cura silenziosa che dai sempre per scontata ma che per noi è tutto.\n\nGrazie per la pazienza infinita, per i consigli dati al momento giusto e per il calore che metti in ogni piccola cosa. Ti auguro un Natale lento, sereno e pieno di cose belle esattamente come te.",
      ps: "Promesso: stasera sparecchio io. (E questa volta non sparisco sul divano dopo il panettone.)",
    },
    {
      id: "papa",
      nome: "Papà",
      iniziale: "P",
      simbolo: "pino",
      sigillo: "bosco",
      saluto: "Caro Papà,",
      messaggio:
        "Sei sempre il punto fermo quando tutto corre troppo veloce: poche parole quando serve, tanta presenza quando conta davvero.\n\nGrazie per tutto quello che mi hai insegnato, anche senza mai farci un discorso sopra. Che questo Natale ti porti un po' di meritato riposo, buon vino e zero imprevisti.",
      ps: "Ho controllato: quest'anno le lucine dell'albero funzionano tutte al primo colpo. Un piccolo miracolo.",
    },
    {
      id: "nonna",
      nome: "Nonna",
      iniziale: "N",
      simbolo: "fiocco",
      sigillo: "oro",
      saluto: "Cara Nonna,",
      messaggio:
        "Il Natale ha il profumo delle tue mani, delle storie raccontate sempre con lo stesso sorriso e dell'abbraccio che fa passare ogni pensiero.\n\nSei la memoria più bella di questa famiglia. Ti auguro tanta salute, giornate luminose e tutto l'amore che ci regali da sempre.",
      ps: "Nessuno al mondo farà mai il brodo buono come il tuo. Nemmeno provandoci con l'intelligenza artificiale.",
    },
    {
      id: "nonno",
      nome: "Nonno",
      iniziale: "N",
      simbolo: "luna",
      sigillo: "bordeaux",
      saluto: "Caro Nonno,",
      messaggio:
        "Ogni volta che ci ritroviamo attorno a questo tavolo, basta una tua battuta per farci sentire subito a casa.\n\nGrazie per la tua saggezza gentile e per come sai guardare le cose con calma e ironia. Buon Natale di cuore, con l'augurio di brindare ancora tantissime volte insieme.",
      ps: "Stasera a tombola siamo alleati, ma non dirlo agli altri.",
    },
    {
      id: "sorella",
      nome: "Elena",
      iniziale: "E",
      simbolo: "stella",
      sigillo: "oro",
      saluto: "Cara Elena,",
      messaggio:
        "Tra mille impegni, corse e messaggi mandati al volo, resti sempre la complice migliore che potessi desiderare.\n\nSono fiero di tutto quello che stai costruendo e ti auguro un anno nuovo leggero, pieno di risate vere e di strade che ti portino esattamente dove vuoi.",
      ps: "Vale per 1 (uno) caffè pagato quando hai bisogno di lamentarti del mondo senza interruzioni.",
    },
    {
      id: "fratello",
      nome: "Luca",
      iniziale: "L",
      simbolo: "pino",
      sigillo: "bosco",
      saluto: "Caro Luca,",
      messaggio:
        "Anche se non ce lo diciamo quasi mai, sapere che ci sei sempre è una delle sicurezze più grandi che ho.\n\nTi auguro un Natale pieno di serenità, belle soddisfazioni e serate passate a ridere fino a tardi come quando eravamo piccoli.",
      ps: "Il regalo fisico è nascosto bene: guarda dietro l'ultimo posto dove cercheresti.",
    },
  ],
};
