"""Le métré : des mesures dites comme sur un chantier, toujours lues de la même façon."""
import pytest

from venio.metre import Ouverture, Piece, absurde, chiffres, lire, quantite

CASES = [
    ("Devis pour Morel, salle de bain 3 m sur 2,40 m, hauteur 2,50 m, avec une porte", "Salle de bain", 300, 240, 250, [(83, 204, 1)]),
    ("cuisine 4m20 par 3m10 hauteur 2m50, une fenêtre de 120 par 115 et deux portes de 83 x 204", "Cuisine", 420, 310, 250, [(120, 115, 1), (83, 204, 2)]),
    ("chambre 3,5 x 4 x 2,5", "Chambre", 350, 400, 250, []),
    ("chambre 2, 3 m par 4 m", "Chambre 2", 300, 400, None, []),
    ("WC 90 par 150 cm, 2,50 m sous plafond", "WC", 90, 150, 250, []),
    ("pièce de 3 mètres 20 sur 2 mètres 40, hauteur sous plafond 2 mètres 50", "", 320, 240, 250, []),
    ("garage 6000 x 3500 hsp 2400, changer la porte de garage", "Garage", 600, 350, 240, []),
    ("entrée 3 par 2, pose porte blindée, 2,6 de haut", "Entrée", 300, 200, 260, []),
    ("salle de bains 300x240, h 250, fenêtre 60x60", "Salle de bains", 300, 240, 250, [(60, 60, 1)]),
    ("Couloir 5 m 50 sur 1 m 2", "Couloir", 550, 120, None, []),
    ("peindre 3 portes, couloir 6m x 1m10 hauteur 2m50", "Couloir", 600, 110, 250, []),
    ("3 m 20 x 2 m 40 et 3 prises", "", 320, 240, None, []),
    ("salle de bain trois mètres vingt sur deux mètres quarante, hauteur deux mètres cinquante, une porte de quatre-vingt-trois par deux cent quatre", "Salle de bain", 320, 240, 250, [(83, 204, 1)]),
    ("receveur 90 x 90, meuble 120 x 85 x 50, salle de bain 3 x 2,4", "Salle de bain", 300, 240, None, []),
    ("bureau 3 x 4 avec un placard 200 x 250", "Bureau", 300, 400, None, []),
    ("chambre de quatre mètres par trois mètres, un mètre dix de haut", "Chambre", 400, 300, 110, []),
]


@pytest.mark.parametrize("said,name,a,b,h,holes", CASES)
def test_reads_dimensions_as_they_are_said(said, name, a, b, h, holes):
    p = lire(said)
    assert (p.nom, p.longueur, p.largeur, p.hauteur, [(o.largeur, o.hauteur, o.nombre) for o in p.ouvertures]) == (name, a, b, h, holes)


def test_quantities_keep_their_calculation():
    p = Piece(longueur=300, largeur=240, hauteur=250, ouvertures=[Ouverture("porte", 83, 204)])
    assert str(quantite(p, "sol").valeur) == "7.20" and quantite(p, "sol").calcul == "3,00 × 2,40 m"
    assert str(quantite(p, "murs").valeur) == "25.31" and quantite(p, "murs").calcul == "10,80 m de tour × 2,50 m − 1,69 m² d'ouvertures"   # 27 − 1,6932
    assert str(quantite(p, "plinthes").valeur) == "9.97"


def test_missing_height_is_asked_not_guessed():
    q = quantite(lire("cuisine 4 par 3"), "murs")
    assert q.valeur is None and q.manque == "la hauteur sous plafond"
    assert "Fenêtre non déduite" in lire("cuisine 4 par 3, une fenêtre").suppositions[0]
    assert quantite(lire("salon 25 m²"), "sol").valeur == 25 and quantite(lire("salon 25 m²"), "murs").valeur is None


def test_a_wall_alone_and_impossible_sizes():
    p = lire("peinture d'un mur de 4 m sur 2,50 m")
    assert p.seul and str(quantite(p, "murs").valeur) == "10.00" and quantite(p, "sol").valeur is None
    assert "c'est bien ça" in absurde(Piece(longueur=30_000, largeur=300))
    assert "ouvertures" in absurde(Piece(longueur=100, largeur=100, hauteur=100, ouvertures=[Ouverture("fenetre", 300, 300)]))
    assert absurde(lire("cuisine 4 par 3")) is None


def test_numbers_written_in_letters():
    assert chiffres("une porte, deux fenêtres et un meuble de cent vingt centimètres à quatre-vingt-dix-sept euros") == "une porte, 2 fenêtres et un meuble de 120 centimètres à 97 euros"
    assert [chiffres(w) for w in ("soixante et onze", "deux mille cinq cents", "quatre-vingts", "un mètre")] == ["71", "2500", "80", "1 mètre"]
