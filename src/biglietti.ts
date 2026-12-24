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
  titolo: "Sotto l'Albero",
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
        "Anche quest'anno hai trasformato ogni giorno normale in qualcosa che sa di casa, con quella cura silenziosa che dai sempre per scontata ma che per noi è tutto.\n\nGrazie per la pazienza infinita, per i consigli dati al momento giusto e per il calore che metti in ogni piccola cosa. Ti auguro un Natale lento, sereno e pieno di cose belle esattamente come te.",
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
        "Sei sempre il punto fermo quando tutto corre troppo veloce: poche parole quando serve, tanta presenza quando conta davvero.\n\nGrazie per tutto quello che mi hai insegnato, anche senza mai farci un discorso sopra. Che questo Natale ti porti un po' di meritato riposo, buon vino e zero imprevisti.",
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
        "Il Natale ha il profumo delle tue mani, delle storie raccontate sempre con lo stesso sorriso e dell'abbraccio che fa passare ogni pensiero.\n\nSei la memoria più bella di questa famiglia. Ti auguro tanta salute, giornate luminose e tutto l'amore che ci regali da sempre.",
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
        "Sei sempre stata un tornado di energia e affetto. \n\nTi auguro un Natale pieno di gioia, serenità e risate in compagnia, che sono sempre la parte migliore delle nostre feste.",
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
        "Grazie per essere sempre pronto alla battuta e a portare il buonumore a tavola.\n\nSpero che questo Natale sia speciale, tranquillo, circondato dalla famiglia e da tutte le cose che ti fanno stare bene.",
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
        "La tua dolcezza e la tua disponibilità rendono sempre i momenti insieme ancora più calorosi.\n\nTi mando i miei auguri più grandi per un Natale pieno di affetto, calore e momenti da ricordare.",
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
        "Tanti auguri di un sereno e felice Natale!\n\nChe queste feste possano portarti riposo, ottimi brindisi e la compagnia delle persone a cui tieni di più. Grazie per la tua allegria.",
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
        "Il tempo vola, ma è sempre bello vederti crescere e diventare grande. \n\nTi auguro un Natale fantastico, pieno di sorprese, videogiochi, divertimento e tutto ciò che desideri per questo nuovo anno.",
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
        "Sei un vero concentrato di dolcezza e simpatia. \n\nSpero che il tuo Natale sia super felice, colorato e magico esattamente come te. Divertiti tantissimo durante queste feste!",
      ps: "Quest'anno niente pacchetti da scartare, ma pensa a quanto spazio libero guadagni nell'armadio! Ti voglio bene, anche in alta definizione.",
    },
  ],
};
