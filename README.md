# app-sprint-summary

**Sprint summary** - aplikacja Forge (Story FRG-12): widget nowych dashboardow Jira (`dashboards:widget`), zamiennik aplikacji Connect *Sprint Summary Gadget* (`pl.hobly.at.onepager`), ktorej nie da sie przeniesc na nowe dashboardy.

- **Ustawienia widgetu**: tablica; opcjonalny filtr zawezajacy; kolumny = nazwa + zbior statusow (domyslnie OPEN / DONE wg kategorii statusow); kolumny *Total* i *Not estimated* (wl./wyl.); liczba zamknietych sprintow; story points i/lub liczba zgloszen; wierszy na strone.
- **Widok**: nazwa tablicy (link), tabela sprintow - ostatnie N zamknietych, aktywne, przyszle - z wartosciami `SP (CT)`; paginacja.
- Liczone z uprawnieniami ogladajacego (`asUser`); story points z pola estymacji tablicy; bez pod-zadan.
- Logika w `src/lib/summary.js` (testy: `npm test`).

Komponent zespolu **FRG** na platformie CI/CD (symulacja). 1 komponent = 1 repo.

Zasady:
- zmiany tylko przez PR do `main`, **tytul PR z kluczem Story lub Bug** (np. `CICD-12 Dodanie walidacji`), squash merge;
- merge do `main` -> (fake) deploy na TEST i zadanie w Jira -> Ready for Test;
- wydanie (UAT/PROD) steruje zadanie Release w Jira (platforma odcina `release/X.Y` z `main`);
- poprawka do wydania: PR do `main` + etykieta `backport release/X.Y` (bot zrobi PR do galezi wydania);
- niegotowa funkcja przed odcieciem: etykieta `behind-flag` na zadaniu + flaga w `flags.yaml` wylaczona dla uat i prod;
- `VERSION` = MAJOR.MINOR nastepnego wydania (po odcieciu bot podbija);
- `api.json` - operacje udostepniane innym; `contracts/<dostawca>.json` - operacje uzywane od dostawcy;
- `migrations/YYYYMMDDHHMM_opis.sql` - tylko expand/contract (DROP/RENAME wymaga etykiety `contract-phase`).
