# MicroGenesis — MVP 2D

Protótipo jogável em **Phaser + TypeScript + Vite** para validar a transição de controle individual para organização de linhagem e colônia.

## Vertical slice v0.3

- Movimento por teclado, setas ou toque/clique no ambiente
- Nutrientes, energia, matéria e colapso metabólico
- Divisão celular com três fenótipos:
  - **Generalista:** equilíbrio entre mobilidade e custo
  - **Exploradora:** busca nutrientes com mais alcance e velocidade
  - **Construtora:** sustenta a matriz defensiva do biofilme
- Predadores com perseguição, dano e recuo
- Quorum sensing com custo energético e coordenação temporária
- Biofilme dependente de construtoras, matéria e fase Colônia
- Progressão Célula → Linhagem → Colônia
- Pressão seletiva com variantes de motilidade, eficiência e resistência, cada uma com custos próprios
- Objetivo jogável de divisão de trabalho e estabilização populacional
- Interface responsiva para desktop e dispositivos móveis
- Direção visual microscópica híbrida: sprites locais, halos químicos, partículas e ambiente procedural

## Executar

```bash
npm install
npm run dev
```

Validação e build:

```bash
npm run typecheck
npm run build
npm run preview
```

## Controles

| Ação | Teclado | Alternativa |
|---|---|---|
| Mover | WASD / setas | Toque ou clique no ambiente |
| Dividir | Espaço | Botão Dividir |
| Selecionar fenótipo | 1 / 2 / 3 | Botões de casta |
| Favorecer variante | 4 / 5 / 6 | Botões de pressão seletiva |
| Emitir quorum | Q | Botão Quorum |
| Alternar biofilme | B | Botão Biofilme |
| Pausar | P | Botão Pausar |
| Reiniciar | R | Botão Reiniciar |

## Arquitetura

- `src/domain/`: estado e regras da simulação, sem dependência do Phaser
- `src/scenes/`: adaptação visual, câmera, input e efeitos
- `src/ui/`: HUD DOM e ações de interface

O estado jogável permanece serializável e separado dos objetos de renderização, preparando o projeto para save, replays e testes determinísticos.

## Direção visual

O campo usa a prancha visual do projeto como base para células, nutrientes e ameaças. A cena combina esses sprites com câmera semântica, gradientes, motes ambientais, trilhas e feedback de coleta, divisão e dano renderizados pelo Phaser.

## Próxima etapa

Adicionar linhagens rivais e visualização de gradientes químicos para testar competição ecológica e leitura espacial.
