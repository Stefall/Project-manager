<?php

declare(strict_types=1);

namespace Vlt\Domain;

use Vlt\Storage\Repository;

/** Paramètres métier. Valeurs par défaut du brief, surchargées par l'onglet SETTINGS. */
final class Settings
{
    public const STATUSES = [
        ['id' => 'À faire', 'color' => 'todo'],
        ['id' => 'En cours', 'color' => 'progress'],
        ['id' => 'En attente', 'color' => 'waiting'],
        ['id' => 'Validation Eureden', 'color' => 'validation'],
        ['id' => 'Attente infos Eureden', 'color' => 'info'],
        ['id' => 'Bloqué', 'color' => 'blocked'],
        ['id' => 'Terminé', 'color' => 'done'],
    ];

    public const DONE = 'Terminé';

    public const PRIORITIES = ['Basse', 'Normale', 'Haute', 'Urgente'];

    public const POLES = [
        ['id' => 'pilotage', 'label' => 'Pilotage / Gestion de projet', 'legacy' => ['Pilotage']],
        ['id' => 'ux-ui', 'label' => 'UX / UI', 'legacy' => ['UX/UI']],
        ['id' => 'da', 'label' => 'Direction artistique', 'legacy' => ['DA / Graphisme']],
        ['id' => 'graphisme', 'label' => 'Graphisme', 'legacy' => ['DA / Graphisme']],
        ['id' => 'redaction', 'label' => 'Rédaction / Contenu', 'legacy' => ['Rédaction']],
        ['id' => 'seo', 'label' => 'SEO', 'legacy' => ['SEO']],
        ['id' => 'dev', 'label' => 'Développement / Intégration', 'legacy' => ['Développement']],
        ['id' => 'social', 'label' => 'Communication / Social media', 'legacy' => []],
        ['id' => 'print', 'label' => 'Print / Édition', 'legacy' => []],
    ];

    public function __construct(private readonly array $values)
    {
    }

    public static function load(Repository $repo): self
    {
        $values = [];
        foreach ($repo->all('SETTINGS') as $row) {
            $values[$row['id']] = $row['value'] ?? null;
        }
        return new self($values);
    }

    public function statuses(): array
    {
        // Non modifiables dans l'interface : une liste enregistrée reçoit les statuts ajoutés depuis.
        $stored = $this->values['statuses'] ?? null;
        if (!is_array($stored) || $stored === []) {
            return self::STATUSES;
        }
        $byId = [];
        foreach ($stored as $s) {
            if (is_array($s) && isset($s['id'])) {
                $byId[$s['id']] = $s;
            }
        }
        $defaultIds = array_column(self::STATUSES, 'id');
        $merged = array_map(fn ($d) => $byId[$d['id']] ?? $d, self::STATUSES);
        foreach ($byId as $id => $s) {
            if (!in_array($id, $defaultIds, true)) {
                $merged[] = $s;
            }
        }
        return $merged;
    }

    public function priorities(): array
    {
        return $this->values['priorities'] ?? self::PRIORITIES;
    }

    public function poles(): array
    {
        return $this->values['poles'] ?? self::POLES;
    }

    public function toArray(): array
    {
        return ['statuses' => $this->statuses(), 'priorities' => $this->priorities(), 'poles' => $this->poles()];
    }
}
