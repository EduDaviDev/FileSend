# FileSend

Ferramenta leve e sem dependências externas para transferir arquivos entre dispositivos na mesma rede local (Wi-Fi / LAN) usando Python e HTML.

## Funcionalidades
- Exibe automaticamente o IP local do servidor com botão de cópia rápida
- Upload de múltiplos arquivos pelo navegador (clique ou arrastar e soltar)
- Listagem e download direto dos arquivos da pasta `Files/`
- Funciona em Linux, Windows, macOS e Android (Termux) usando apenas a biblioteca padrão do Python

## Como usar

1. Clone ou baixe este repositório:
   ```bash
   git clone https://github.com
   cd FileSend
   ```

2. Inicie o servidor:
   ```bash
   python3 "Open Server.py"
   ```
   *(Opcional: passe outra porta como argumento, ex: `python3 "Open Server.py" 9000`)*

3. Abra o endereço exibido no terminal (ex: `http://192.168.1.15:8000`) no navegador do celular ou de outro computador na mesma rede.

## Aviso
O FileSend foi projetado para uso em **redes locais confiáveis**. Não exponha o servidor diretamente na internet pública sem autenticação ou criptografia.

