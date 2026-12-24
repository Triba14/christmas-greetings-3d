/**
 * ============================================================================
 *  BIGLIETTI DI NATALE — Configurazione e Dediche
 * ============================================================================
 */

export type SimboloOrnamento = "stella" | "pino" | "fiocco" | "luna";
export type ColoreSigillo =
  | "bordeaux"
  | "blu"
  | "oro"
  | "prugna"
  | "bosco"
  | "rame"
  | "ottanio"
  | "rosa";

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
        "Tra mille cose da incastrare tutto l'anno, almeno a Natale vale la regola ufficiale di rallentare e godersi la giornata senza guardare l'orologio.\n\nGrazie per come tieni insieme tutto senza mai farlo pesare. Goditi queste feste come si deve!",
      ps: "Niente pacchetti materiali quest'anno: l'intelligenza artificiale mi ha assicurato che la mia affascinante presenza basta e avanza (e guai a smentirla)!",
    },
    {
      id: "papa",
      nome: "Papà",
      iniziale: "P",
      simbolo: "pino",
      sigillo: "blu",
      saluto: "Caro Papà,",
      messaggio:
        "Che sia la volta buona di mettere in pausa tutto il resto, sedersi comodi a tavola e godersi qualche giorno senza imprevisti né corse.\n\nBuon Natale, brinda anche per me e ricarica le batterie come meriti!",
      ps: "Visto che i regali veri finisci sempre per doverli montare tu, quest'anno ti ho risparmiato la fatica. Un abbraccio digitale, zero viti e zero brugole!",
    },
    {
      id: "nonnarosetta",
      nome: "Nonna Rosetta",
      iniziale: "R",
      simbolo: "fiocco",
      sigillo: "oro",
      saluto: "Cara Nonna Rosetta,",
      messaggio:
        "Alla fine il bello del Natale è proprio ritrovarsi tutti insieme attorno allo stesso tavolo, fare due chiacchiere con calma e prendersi il tempo che durante l'anno vola sempre via.\n\nBuon Natale di cuore, goditi ogni momento di queste feste!",
      ps: "Per quest'anno niente pacchetti da scartare, ma prometto ufficialmente di fare il bis (e il tris) al cenone. Quello vale molto di più!",
    },
    {
      id: "ziaalessandra",
      nome: "Zia Alessandra",
      iniziale: "A",
      simbolo: "luna",
      sigillo: "prugna",
      saluto: "Cara Zia Alessandra,",
      messaggio:
        "Speriamo in un Natale pieno di risate, zero stress e qualche bel brindisi fatto come si deve.\n\nGoditi questi giorni di stacco dalla solita routine e preparati a iniziare l'anno nuovo col piede giusto!",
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
        "Il programma ideale per queste feste è semplice: tavola piena, chiacchiere leggere, qualche buona battuta e zero fretta di alzarsi da tavola.\n\nBuon Natale e goditi questi giorni di meritato riposo!",
      ps: "Non ti ho comprato nulla di fisico per non occuparti spazio in casa: così hai ufficialmente più posto in dispensa per il panettone. Una genialata, vero?",
    },
    {
      id: "ziarossana",
      nome: "Zia Rossana",
      iniziale: "R",
      simbolo: "fiocco",
      sigillo: "rame",
      saluto: "Cara Zia Rossana,",
      messaggio:
        "Una pausa vera dalla corsa di tutti i giorni, un po' di bella compagnia e la scusa perfetta per passare finalmente del tempo insieme con calma.\n\nBuon Natale e buone feste, che siano giorni leggeri e piacevoli!",
      ps: "Niente doni materiali sotto l'albero quest'anno: ho puntato tutto sull'affetto (e sul salvare la sanità mentale dei corrieri il 24 dicembre)!",
    },
    {
      id: "ziogiovanni",
      nome: "Zio Giovanni",
      iniziale: "G",
      simbolo: "pino",
      sigillo: "blu",
      saluto: "Caro Zio Giovanni,",
      messaggio:
        "Tra un brindisi e l'altro, ti auguro di staccare davvero la spina in questi giorni e di goderti il lato migliore delle feste: buona compagnia, relax e zero pensieri.\n\nBuon Natale e in alto i calici per l'anno che arriva!",
      ps: "Il mio regalo per te è 100% digitale e a zero emissioni, ma soprattutto... ti risparmia il sorriso di circostanza di quando scarti l'ennesima cravatta!",
    },
    {
      id: "niccolo",
      nome: "Niccolò",
      iniziale: "N",
      simbolo: "stella",
      sigillo: "ottanio",
      saluto: "Caro Niccolò,",
      messaggio:
        "Finalmente un po' di giorni off per fare solo quello che ti va, divertirti e goderti le feste senza sveglie e senza fretta.\n\nBuon Natale! Spacca tutto anche nell'anno nuovo!",
      ps: "L'intelligenza artificiale dice che ormai i veri pro fanno solo regali digitali: zero carta da buttare e un buono valido per una sfida quando vuoi!",
    },
    {
      id: "gaia",
      nome: "Gaia",
      iniziale: "G",
      simbolo: "luna",
      sigillo: "rosa",
      saluto: "Cara Gaia,",
      messaggio:
        "Giorni di festa, zero pensieri e tutta la libertà di godersi il meglio di questo periodo tra risate, relax e belle serate.\n\nBuon Natale! Che sia un'ottima chiusura d'anno e un inizio ancora migliore!",
      ps: "Quest'anno niente pacchetti da scartare, ma pensa a quanto spazio libero guadagni nell'armadio! Ti voglio bene, anche in alta definizione.",
    },
  ],
};
