// Perguntas frequentes em português. As respostas descrevem o que existe hoje em Portugal.
export const FAQ: { group: string; items: [string, string][] }[] = [
  { group: "Funcionamento", items: [
    ["Os meus clientes têm de criar uma conta?", "Não. Respondem às perguntas, escolhem um horário e deixam os seus contactos. Um link pessoal permite-lhes depois reagendar ou cancelar."],
    ["Posso mudar as perguntas feitas aos clientes?", "Sim: os textos, os ícones e o que é obrigatório. Prepara as alterações em rascunho e publica quando estiver pronto."],
    ["Como são calculados os horários livres?", "A partir do horário de cada pessoa da equipa, das pausas, das ausências, dos feriados nacionais portugueses, do prazo mínimo e do tempo de deslocação entre duas marcações. Um horário já reservado não é proposto a mais ninguém."],
    ["A minha página vai ser igual à dos outros?", "Não. Cada página começa com a sua própria composição e depois escolhe entre dez modelos, as suas cores, as suas fotografias, o tipo de letra e as animações. Vê o resultado em direto antes de guardar."],
    ["Os meus clientes podem escolher com quem marcam?", "Sim, se ativar essa opção. O cliente escolhe a pessoa antes do horário, entre as que fazem o serviço pedido."],
    ["Posso fazer promoções?", "Sim: uma percentagem, um valor a menos ou um preço especial, nos serviços e nas datas que quiser. O novo preço aparece sozinho na sua página e nos e-mails, com o antigo riscado."],
    ["Posso abrir excecionalmente num domingo?", "Sim: escolha o dia, as horas e a pessoa. Os clientes podem marcar de imediato e o seu horário habitual não muda."],
    ["Tenho clientes que falam francês. E agora?", "Cada página de marcações em português pode também ser lida em francês, com um só toque."],
  ] },
  { group: "Chamadas perdidas e SMS", items: [
    ["Como sabe o Veanio que não atendi uma chamada?", "Com a aplicação Veanio, no seu telemóvel Android: deteta a chamada perdida e envia o SMS a partir do seu número, mesmo fechada. Mantém o seu número de sempre."],
    ["E se eu tiver um iPhone?", "A resposta automática por SMS só funciona, por agora, com um telemóvel Android. Com um iPhone, tem na mesma a página de marcações, a agenda, os lembretes por e-mail e as fichas de clientes."],
    ["Quanto custam os SMS?", "Saem do seu telemóvel, com o seu tarifário: o Veanio não cobra nada por eles. Se o seu tarifário incluir SMS ilimitados, não paga nada a mais."],
    ["Um cliente pode receber vários SMS?", "Não: um só SMS para chamadas seguidas, um máximo por número em 30 dias, nunca de noite, nunca para um número oculto, fixo ou estrangeiro, nem para quem já tem marcação ou pediu para não receber mais."],
  ] },
  { group: "Dados e segurança", items: [
    ["Onde estão alojados os dados?", "Na União Europeia. Os dados de cada empresa estão isolados ao nível da própria base de dados."],
    ["Quem é responsável pelos dados dos meus clientes?", "É responsável pelo tratamento dos dados dos seus clientes; o Veanio atua como subcontratante, apenas por sua conta. Os seus clientes nunca são contactados pelo Veanio para outra coisa que não a marcação consigo."],
    ["As fotografias enviadas pelos clientes estão protegidas?", "Só a sua empresa tem acesso, e as imagens são regravadas para eliminar os metadados, incluindo a posição GPS."],
  ] },
  { group: "Subscrição", items: [
    ["Há fidelização?", "Não no plano mensal: cancela quando quiser, com efeito no fim do mês pago. O plano anual é de 12 meses, em troca de 15 % de desconto (397,80 € por ano em vez de 468 €)."],
    ["O que acontece às minhas marcações se a subscrição parar?", "As marcações já confirmadas mantêm-se, com os respetivos lembretes. Só as novas marcações ficam suspensas."],
  ] },
];
