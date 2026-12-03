export type Ampel = 'rot' | 'gelb' | 'gruen';

export interface Regeln {
  _info?: string;
  version: string;
  lizenzenZulaessig: string[];
  lizenzenUnzulaessig: string[];
  lizenzUnbekannt: string[];
  verlageUndPlattformen: string[];
  eigenLizenzAnbieter: string[];
  bezahlAnbieter: string[];
  offeneQuellen: Record<string, string>;
  quelleNichtNachvollziehbar: {
    privateChatLinks: string[];
    nurStartseite: boolean;
    wortlisteQuelle: string[];
    suchmaschinen?: string[];
    bildDateiEndungen?: string[];
  };
  kiHinweis: { autorMuster: string[]; hinweis: string };
  mehrwert: {
    generischeTitel: string[];
    platzhalterTexte: string[];
    freiTextTypen: string[];
    listenTextTypen: string[];
    wenigTextZeichen: number;
    hinweisNurAlsIndiz: boolean;
    aufgabenMin?: number;
    inhaltMinZeichen?: number;
    verdachtAbIndizien?: number;
  };
  ampel: { rot: string[]; gelb: string[]; gruen: string[] };
}

/** Rechteangaben eines Mediums (Bild/Video/Audio). */
export interface Rechte {
  license: string;
  version: string;
  author: string;
  source: string;
  title: string;
}

export type Besitzerart = 'metadata' | 'copyright';

export interface Medium {
  klasse: 'bild' | 'video' | 'audio';
  /** Pfad aus der content.json (z. B. images/file-123.jpg) oder Einbettungs-URL */
  pfad: string;
  besitzerLibrary: string; // z. B. "H5P.Image 1.1"
  besitzerTyp: string; // z. B. "H5P.Image"
  /** woher die Rechte stammen */
  rechteQuelle: Besitzerart;
  rechte: Rechte;
  /** Rechte des Besitzer-Elements (metadata), falls nicht maßgeblich */
  elementRechte?: Rechte;
  /** Rechte am Pfad-Objekt (copyright), falls nicht maßgeblich */
  bildRechte?: Rechte;
  /** Einbettung (z. B. YouTube): Host, keine eigenen Angaben nötig */
  externHost?: string;
  hinweise: string[];
}

export interface Befund {
  id: string; // Regel-ID
  ampel: Ampel;
  text: string; // Klartext
}

export interface Bewertung {
  ampel: Ampel;
  befunde: Befund[];
  hinweise: string[];
}
