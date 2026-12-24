/**
 * ============================================================================
 *  BIGLIETTI DI NATALE — Configurazione e Dediche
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
  titolo: "Buon Natale",
  sottotitolo: "Ruota o zooma l'albero e tocca il tuo nome",
  data: "Vigilia di Natale · 2026",
  firma: "Con affetto, Giuseppe",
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
        "Ti auguro un Natale tranquillo, passato bene e senza troppe corse, con il tempo giusto per godersi la giornata.\n\nGrazie per esserci sempre e per tutto quello che fai ogni giorno. Buone feste e un abbraccio grande!",
      ps: "Niente pacchetti materiali quest'anno: l'intelligenza artificiale mi ha assicurato che la mia affascinante presenza basta e avanza (e guai a smentirla)!",
    },
    {
      id: "papa",
      nome: "Papà",
      iniziale: "P",
      simbolo: "pino",
      sigillo: "bosco",
      saluto: "Caro Papà,",
      messaggio:
        "Ti auguro un Natale sereno e rilassato, con un po' di meritato riposo, buona compagnia e zero pensieri.\n\nGrazie per esserci sempre. Goditi queste feste e brinda anche per me!",
      ps: "Visto che i regali veri finisci sempre per doverli montare tu, quest'anno ti ho risparmiato la fatica. Un abbraccio digitale, zero viti e zero brugole!",
    },
    {
      id: "nonnarosetta",
      nome: "Nonna Rosetta",
      iniziale: "N",
      simbolo: "fiocco",
      sigillo: "oro",
      saluto: "Cara Nonna Rosetta,",
      messaggio:
        "Tanti auguri di Buon Natale! Spero che tu possa passare questi giorni con tranquillità, in buona compagnia e circondata dalle persone a cui vuoi bene.\n\nTi auguro tanta salute e un nuovo anno sereno. Un abbraccio grande!",
      ps: "Per quest'anno niente pacchetti da scartare, ma prometto ufficialmente di fare il bis (e il tris) al cenone. Quello vale molto di più!",
    },
    {
      id: "ziaalessandra",
      nome: "Zia Alessandra",
      iniziale: "A",
      simbolo: "luna",
      sigillo: "bordeaux",
      saluto: "Cara Zia Alessandra,",
      messaggio:
        "Ti auguro un Natale sereno, allegro e passato come si deve, tra chiacchiere, risate e un po' di meritato relax.\n\nBuone feste e che il nuovo anno ti porti tante belle soddisfazioni!",
      ps: "Volevo farti un regalo fisico, ma l'impatto ambientale era troppo alto... quindi goditi questo capolavoro ecologico, artigianale e 100% virtuale!",
    },
    {
      id: "ziomaurizio",
      nome: "Zio Maurizio",
      iniziale: "M",
      simbolo: "stella",
      sigillo: "bosco",
      saluto: "Caro Zio Maurizio,",
      messaggio:
        "Tanti auguri di Buon Natale! Ti auguro delle feste tranquille, all'insegna della buona tavola, delle risate e del tempo passato bene insieme.\n\nGoditi questi giorni di riposo e un brindisi al nuovo anno!",
      ps: "Non ti ho comprato nulla di fisico per non occuparti spazio in casa: così hai ufficialmente più posto in dispensa per il panettone. Una genialata, vero?",
    },
    {
      id: "ziarossana",
      nome: "Zia Rossana",
      iniziale: "R",
      simbolo: "fiocco",
      sigillo: "oro",
      saluto: "Cara Zia Rossana,",
      messaggio:
        "Ti mando i miei migliori auguri per un Natale sereno e piacevole, pieno di bei momenti da condividere con chi ti sta a cuore.\n\nBuone feste e che l'anno nuovo inizi nel modo migliore!",
      ps: "Niente doni materiali sotto l'albero quest'anno: ho puntato tutto sull'affetto (e sul salvare la sanità mentale dei corrieri il 24 dicembre)!",
    },
    {
      id: "ziogiovanni",
      nome: "Zio Giovanni",
      iniziale: "G",
      simbolo: "pino",
      sigillo: "bordeaux",
      saluto: "Caro Zio Giovanni,",
      messaggio:
        "Buon Natale e buone feste! Ti auguro giornate tranquille, un po' di riposo e tanti bei momenti in compagnia.\n\nChe il nuovo anno sia sereno e ricco di cose positive. Un grande abbraccio!",
      ps: "Il mio regalo per te è 100% digitale e a zero emissioni, ma soprattutto... ti risparmia il sorriso di circostanza di quando scarti l'ennesima cravatta!",
    },
    {
      id: "niccolo",
      nome: "Niccolò",
      iniziale: "N",
      simbolo: "stella",
      sigillo: "bosco",
      saluto: "Caro Niccolò,",
      messaggio:
        "Buon Natale! Ti auguro delle feste super divertenti, tra relax, buona compagnia e tutto quello che ti fa stare bene.\n\nGoditi questi giorni e in bocca al lupo per tutto quello che verrà nell'anno nuovo!",
      ps: "L'intelligenza artificiale dice che ormai i veri pro fanno solo regali digitali: zero carta da buttare e un buono valido per una sfida quando vuoi!",
    },
    {
      id: "gaia",
      nome: "Gaia",
      iniziale: "G",
      simbolo: "luna",
      sigillo: "oro",
      saluto: "Cara Gaia,",
      messaggio:
        "Tanti auguri di Buon Natale! Spero che tu possa passare delle feste belle, serene e piene di momenti divertenti.\n\nGoditi questi giorni di festa e che il nuovo anno ti porti tante belle novità!",
      ps: "Quest'anno niente pacchetti da scartare, ma pensa a quanto spazio libero guadagni nell'armadio! Ti voglio bene, anche in alta definizione.",
    },
  ],
};
