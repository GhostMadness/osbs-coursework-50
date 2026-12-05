# osbs-coursework-50

Курсовая работа по ОСБС, вариант 50 «Распределение файлов по сбалансированным пакетам».

## Учебный стенд

Ubuntu Server 24.04.3 LTS установлена в виртуальной машине VirtualBox `OSBS-50`. Машине выделены 2 виртуальных процессора, 2048 МБ оперативной памяти и динамический диск VDI ёмкостью 20 ГиБ.

## Локальный доступ из Windows

Сетевой адаптер виртуальной машины работает в режиме NAT. В VirtualBox настроены два правила TCP.

| Назначение | Адрес и порт Windows | Порт Ubuntu |
|---|---|---|
| SSH | `127.0.0.1:2222` | `22` |
| HTTP | `127.0.0.1:8080` | `80` |

Чтобы войти на запущенную ВМ, выполните команду в PowerShell.

```powershell
ssh -p 2222 artem@127.0.0.1
```

Вход по SSH проверен.

После входа в Ubuntu проверьте имя сервера и текущего пользователя. На учебном стенде команды `hostname` и `whoami` вернули `osbs-50` и `artem` соответственно.

## Подготовка пакетов Ubuntu

Перед установкой серверных инструментов обновите список доступных пакетов в SSH-сеансе.

```bash
sudo apt update
```

На стенде APT получил данные из репозиториев Ubuntu и завершил чтение списков пакетов.

Установите Nginx и инструменты для доступа к серверу.

```bash
sudo apt install -y openssh-server nginx curl ca-certificates
```

Для проверки откройте `http://127.0.0.1:8080/` в браузере Windows. На учебном стенде Nginx вернул HTTP 200 и стартовую страницу «Welcome to nginx!». Так проверен проброс TCP с порта 8080 в Windows на порт 80 в Ubuntu.

Установите инструменты для работы с исходниками, архивами, базой данных и учебными скриптами.

```bash
sudo apt install -y git xz-utils sqlite3 python3
```

| Команда проверки | Версия на стенде |
|---|---|
| `git --version` | 2.43.0 |
| `xz --version` | 5.4.5 |
| `sqlite3 --version` | 3.45.1 |
| `python3 --version` | 3.12.3 |

## Автозапуск SSH

В Ubuntu включите автозапуск OpenSSH и проверьте состояние службы.

```bash
sudo systemctl enable --now ssh
systemctl status ssh --no-pager
```

На стенде `ssh.service` имеет статус `enabled` (автозапуск включён) и `active (running)` (служба работает). Журнал SSH подтвердил успешный вход пользователя `artem` по паролю.

Автозапуск проверен перезагрузкой ВМ. Команда `sudo reboot` завершила SSH-сеанс. После появления `osbs-50 login:` в консоли VirtualBox пользователь снова подключился из PowerShell. В новом сеансе команда `uptime -s` показала время загрузки `2026-12-03 17:57:38` по часам Ubuntu.

## Подготовка Node.js

В Ubuntu x86-64 скачайте архив Node.js v24.22.2 и список контрольных сумм из каталога этого выпуска.

```bash
mkdir -p ~/filelab-install
cd ~/filelab-install
curl -fLO https://nodejs.org/dist/v24.22.2/node-v24.22.2-linux-x64.tar.xz
curl -fLO https://nodejs.org/dist/v24.22.2/SHASUMS256.txt
grep -F '  node-v24.22.2-linux-x64.tar.xz' SHASUMS256.txt > node-checksum.txt
sha256sum -c node-checksum.txt
```

На стенде проверка завершилась сообщением `node-v24.22.2-linux-x64.tar.xz: OK`.

После успешной проверки распакуйте архив из текущей папки в `/opt/node24` и добавьте ссылки на исполняемые файлы в `/usr/local/bin`.

```bash
sudo mkdir -p /opt/node24
sudo tar -xJf node-v24.22.2-linux-x64.tar.xz -C /opt/node24 --strip-components=1
sudo ln -sfn /opt/node24/bin/node /usr/local/bin/node
sudo ln -sfn /opt/node24/bin/npm /usr/local/bin/npm
```

На стенде команда `node --version` вернула `v24.22.2`, а `npm --version` — `11.19.1`.

Для проверки встроенного модуля SQLite выполните в Ubuntu запрос к базе в оперативной памяти.

```bash
node <<'JS'
const { DatabaseSync } = require('node:sqlite');
const db = new DatabaseSync(':memory:');
console.log(db.prepare('select 1 as ok').get());
db.close();
JS
```

На стенде Node.js вывел `[Object: null prototype] { ok: 1 }`.

## Учебный веб-пример

Откройте PowerShell в папке студенческого комплекта, где находится каталог `web-starter`, и скопируйте его в домашнюю папку пользователя Ubuntu.

```powershell
scp -P 2222 -r .\web-starter artem@127.0.0.1:~/
```

После копирования команда `ls ~/web-starter` в Ubuntu показала папку `public` и файлы `package.json`, `package-lock.json`, `README.txt`, `sample.txt`, `server.mjs`.

В SSH-сеансе установите зависимости и запустите учебный сервер.

```bash
cd ~/web-starter
npm ci
node server.mjs
```

На стенде `npm ci` установил 73 пакета. При запуске сервер вывел `Откройте http://127.0.0.1:3001`. Этот адрес относится к Ubuntu. Оставьте SSH-сеанс открытым, пока работаете с примером.

Во втором окне PowerShell запустите SSH-туннель и оставьте его открытым.

```powershell
ssh -p 2222 -L 3001:127.0.0.1:3001 artem@127.0.0.1
```

В браузере Windows откройте `http://127.0.0.1:3001/` и нажмите «Проверить сервер». На стенде страница показала ответ `{"status":"ok"}` на запрос `GET /api/health`.

Для проверки загрузки выберите в форме файл `web-starter/sample.txt` из студенческого комплекта и нажмите «Отправить файл». В ответ на `POST /api/inspect` страница показала `{"name":"sample.txt","bytes":11,"lines":2}`. Размер и число строк совпали с контрольными значениями из методички.

Во вкладке «Сеть» инструментов разработчика зафиксирован запрос `POST http://127.0.0.1:3001/api/inspect` со статусом `200 OK`.

В учебной копии `~/web-starter/public/index.html` заголовок `h1` изменён на «Файловый сервис - вариант 50». После обновления страницы браузер показал новый заголовок, а запрос `GET /` завершился со статусом `200`.

В обработчик `GET /api/health` в учебной копии `~/web-starter/server.mjs` добавлено поле `message`. После перезапуска Node.js кнопка «Проверить сервер» показала `{"status":"ok","message":"Сервер варианта 50 работает"}`. Во вкладке «Сеть» у этого запроса был статус `200`.

## Демонстрационные службы Linux

Для первого переноса откройте PowerShell в папке студенческого комплекта и скопируйте каталог `demo` на ВМ.

```powershell
scp -P 2222 -r .\demo artem@127.0.0.1:~/filelab-demo
```

На стенде команда `ls ~/filelab-demo` показала каталоги `deploy`, `public` и файлы `install-demo.sh`, `package.json`, `server.mjs`, `worker.mjs`.

На выделенной учебной ВМ перейдите в каталог примера, прочитайте сценарий установки (клавиша `q` закрывает просмотр) и запустите его.

```bash
cd ~/filelab-demo
less install-demo.sh
sudo bash install-demo.sh
```

При установке проверка конфигурации Nginx прошла успешно. systemd создал ссылки автозапуска для `filelab-api` и `filelab-worker`. После успешного запроса к `/api/health` через Nginx сценарий вывел `Demo installed. Check /api/health and read the service journals.`

Для проверки в Ubuntu выполните команды:

```bash
systemctl is-active filelab-api filelab-worker nginx
curl -fsS http://127.0.0.1:3000/api/health
curl -fsS http://127.0.0.1/api/health
```

Каждая из трёх служб вернула `active`. На запрос напрямую к Node.js (порт 3000) и через Nginx (порт 80) ответил один процесс. В обоих ответах были `status: ok`, `version: infrastructure-demo`, `topic: demo` и PID 2298 на момент проверки.

В браузере Windows откройте `http://127.0.0.1:8080/` и нажмите «Проверить API». На странице «Проверка учебного сервера» появился ответ `{"status":"ok","version":"infrastructure-demo","topic":"demo","pid":2298}`. PID совпал с ответами обоих запросов из Ubuntu.

### Владельцы и права

Права на стенде проверены командами `ls -ld /opt/filelab /var/lib/filelab /etc/filelab.env` и `ls -ld /var/www/filelab`.

| Путь | Владелец и группа | Права | Назначение |
|---|---|---|---|
| `/etc/filelab.env` | `root:root` | `600` | Только владелец может читать и изменять настройки. |
| `/opt/filelab` | `root:root` | `755` | Служба может просматривать каталог кода. Запись разрешена владельцу. |
| `/var/www/filelab` | `root:root` | `755` | Каталог статического сайта доступен для чтения и прохода. Запись разрешена владельцу. |
| `/var/lib/filelab` | `filelab:filelab` | `750` | Служба может создавать файлы данных. Группа может просматривать каталог. |

Команда `namei -l /var/lib/filelab` показала, что у каталогов `/`, `/var` и `/var/lib` владелец и группа `root:root`, права `755`. Пользователь службы может пройти через каждый из них и записывать данные в принадлежащий ему каталог `/var/lib/filelab`.

Пользователи запущенных процессов проверены командой `ps -eo user,pid,ppid,args | grep '[n]ode'`. На момент проверки у обоих процессов был пользователь `filelab` и PPID 1. Сервер `/opt/filelab/server.mjs` имел PID 2298, совпадающий с полем `pid` в ответе API. Обработчик `/opt/filelab/worker.mjs` имел отдельный PID 2302.

### Настройки запуска API и обработчика

Команда `systemctl cat filelab-api --no-pager` показала файл `/etc/systemd/system/filelab-api.service`. В секции `[Service]` заданы пользователь и группа `filelab`, рабочий каталог `/opt/filelab` и команда запуска `/usr/local/bin/node /opt/filelab/server.mjs`. Параметры `Restart=on-failure` и `RestartSec=3` задают перезапуск после сбоя с задержкой в три секунды. Штатная остановка через `systemctl stop` оставляет службу остановленной.

Команда `systemctl cat filelab-worker --no-pager` показала в файле `/etc/systemd/system/filelab-worker.service` строку `ExecStart=/usr/local/bin/node /opt/filelab/worker.mjs`. Пользователь и группа обработчика — `filelab`, рабочий каталог — `/opt/filelab`. Команда запуска совпала с выводом `ps` для процесса обработчика.

### Проверка после включения ВМ

После запуска ранее выключенной ВМ выполните в SSH-сеансе:

```bash
systemctl is-enabled filelab-api filelab-worker nginx
systemctl is-active filelab-api filelab-worker nginx
```

Для всех трёх служб первая команда вернула `enabled`, вторая — `active`. После загрузки запрос из Windows к `http://127.0.0.1:8080/api/health` вернул `status: ok` и PID 670.

### Обслуживание страницы и API через Nginx

Конфигурация проверена командой `cat /etc/nginx/sites-enabled/filelab`. Nginx слушает порт 80. Директивы `root /var/www/filelab;` и `index index.html;` задают файл `/var/www/filelab/index.html` для запроса к `/`.

В блоке `location /api/` указано `proxy_pass http://127.0.0.1:3000;`. Благодаря такой записи Nginx передаёт исходный путь запроса: обращение браузера к `/api/health` поступает в Node.js как `/api/health`.

После загрузки ВМ команда `sudo ss -ltnp` показала следующие слушающие TCP-сокеты:

| Служба | Адрес в Ubuntu | Назначение |
|---|---|---|
| SSH | `0.0.0.0:22`, `[::]:22` | Приём SSH-соединений по IPv4 и IPv6. |
| Nginx | `0.0.0.0:80` | Приём HTTP-запросов на всех IPv4-интерфейсах ВМ. |
| API Node.js | `127.0.0.1:3000` | Приём запросов внутри ВМ. В выводе `ss` указан `MainThread` с PID 670, совпадающим с полем `pid` в ответе `/api/health` после загрузки. |

## Контрольный пример варианта 50

При двух пакетах каждый очередной файл целиком попадает в пакет с наименьшей суммой исходных размеров. При равных суммах выбирается пакет с меньшим номером.

| Файл в порядке обработки | Размер, байт | Выбранный пакет | Пакет № 1 после шага, байт | Пакет № 2 после шага, байт |
|---|---:|---:|---:|---:|
| `f1.bin` | 8 | 1 | 8 | 0 |
| `f2.bin` | 7 | 2 | 8 | 7 |
| `f3.bin` | 6 | 2 | 8 | 13 |
| `f4.bin` | 5 | 1 | 13 | 13 |

Состав пакетов и итоговые суммы ручного расчёта совпали с `cases/50/expected.json` из учебного комплекта. Дисбаланс равен 13 − 13 = 0 байт.

### Проверка функции распределения

`distribute.mjs` экспортирует функцию `distribute(files, packageCount)`. Она принимает имена и исходные размеры файлов, возвращает состав каждого пакета и сумму байтов. Для повторной проверки из корня репозитория укажите каталог случая:

```powershell
node verify-distribute.mjs "../Комплект_для_студентов_53_темы/cases/50"
```

Скрипт читает порядок файлов из `case.json`, получает их размеры с диска и сверяет состав, суммы и дисбаланс с `expected.json`. На Windows с Node.js v24.19.0 прошли три проверки: контрольный случай с двумя пакетами, сохранение входного порядка при равных размерах и распределение тех же четырёх файлов по трём пакетам (8, 7 и 11 байт).
